import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Sprint 10 — RAG knowledge base ingestion with Pinecone.
 * Supports PDF, Markdown, CSV, and plain text.
 * Chunks documents, generates Mistral embeddings, upserts to Pinecone.
 */
export interface IngestResult {
  docId: string;
  chunksCreated: number;
  status: 'READY' | 'FAILED';
  error?: string;
}

interface EmbeddingResponse {
  data?: Array<{ embedding: number[] }>;
  object?: string;
}

const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 200;
const PINECONE_NAMESPACE = 'assuvo-kb';

/** Each organization gets its own Pinecone namespace → strict multi-tenancy. */
function namespaceFor(organizationId: string): string {
  return `${PINECONE_NAMESPACE}-${organizationId}`;
}

@Injectable()
export class KnowledgeIngestionService {
  private readonly logger = new Logger(KnowledgeIngestionService.name);
  private readonly pineconeApiKey: string;
  private readonly pineconeIndex: string;
  private readonly pineconeHost: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.pineconeApiKey = this.config.getOrThrow<string>('PINECONE_API_KEY');
    this.pineconeIndex = this.config.getOrThrow<string>('PINECONE_INDEX');
    this.pineconeHost = this.config.getOrThrow<string>('PINECONE_HOST'); // e.g., https://<index>-<project>.svc.<region>.pinecone.io
  }

  async ingestDocument(
    organizationId: string,
    file: Express.Multer.File,
    sourceType: string,
    sourceUrl?: string,
  ): Promise<IngestResult> {
    const apiKey = this.config.get<string>('MISTRAL_API_KEY');
    if (!apiKey) {
      throw new Error('MISTRAL_API_KEY not configured');
    }

    const doc = await this.prisma.knowledgeDoc.create({
      data: {
        organizationId,
        name: file.originalname,
        sourceType: sourceType.toUpperCase(),
        sourceUrl,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        status: 'PROCESSING',
      },
    });

    let chunks: string[] = [];

    try {
      const text = await this.extractText(file, sourceType);
      chunks = this.chunkText(text);

      if (chunks.length === 0) {
        const msg = 'DOCUMENT_EMPTY_OR_TOO_SHORT';
        await this.prisma.knowledgeDoc.update({
          where: { id: doc.id },
          data: { status: 'FAILED', error: msg },
        });
        this.logger.warn(`[knowledge] doc=${doc.id} empty or too short, not indexed`);
        return { docId: doc.id, chunksCreated: 0, status: 'FAILED', error: msg };
      }

      let created = 0;
      const vectors: Array<{ id: string; values: number[]; metadata: Record<string, unknown> }> = [];

      for (let i = 0; i < chunks.length; i++) {
        const embedding = await this.embedText(chunks[i], apiKey);
        const pineconeId = `${doc.id}-${i}`;
        vectors.push({
          id: pineconeId,
          values: embedding,
          metadata: {
            docId: doc.id,
            organizationId,
            content: chunks[i].slice(0, 2000), // Pinecone metadata size limit
            chunkIndex: i,
            sourceType: sourceType.toUpperCase(),
          },
        });
      }

      // Batch upsert to Pinecone (per-organization namespace)
      if (vectors.length > 0) {
        await this.pineconeUpsert(vectors, namespaceFor(organizationId));
      }

      // Update local DB with pineconeIds
      for (let i = 0; i < chunks.length; i++) {
        const pineconeId = `${doc.id}-${i}`;
        await this.prisma.knowledgeChunk.create({
          data: {
            docId: doc.id,
            organizationId,
            content: chunks[i],
            pineconeId,
            chunkIndex: i,
          },
        });
        created++;
      }

      await this.prisma.knowledgeDoc.update({
        where: { id: doc.id },
        data: { status: 'READY', chunkCount: created },
      });

      this.logger.log(`[knowledge] doc=${doc.id} chunks=${created} upserted to Pinecone`);
      return { docId: doc.id, chunksCreated: created, status: 'READY' };
    } catch (error) {
      const msg = (error as Error).message;
      await this.prisma.knowledgeDoc.update({
        where: { id: doc.id },
        data: { status: 'FAILED', error: msg.slice(0, 500) },
      });
      // Cleanup Pinecone vectors on failure
      try {
        const ids = Array.from({ length: chunks.length }, (_, i) => `${doc.id}-${i}`);
        await this.pineconeDelete(ids, namespaceFor(organizationId));
      } catch {
        // Ignore cleanup failures
      }
      this.logger.error(`[knowledge] doc=${doc.id} failed: ${msg}`);
      return { docId: doc.id, chunksCreated: 0, status: 'FAILED', error: msg };
    }
  }

  private async extractText(file: Express.Multer.File, sourceType: string): Promise<string> {
    const buffer = file.buffer;
    const type = sourceType.toUpperCase();

    if (type === 'MD' || type === 'TEXT' || type === 'TXT') {
      return buffer.toString('utf-8');
    }

    if (type === 'CSV') {
      return buffer.toString('utf-8');
    }

    if (type === 'PDF') {
      // pdf-parse v2 exports a PDFParse class (getText on an instance);
      // pdf-parse v1 exported a callable function directly. Support both.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const loaded = require('pdf-parse') as unknown;
      const pdfParseModule = loaded as {
        PDFParse?: new (
          data: Uint8Array,
        ) => { getText(): Promise<{ text: string }>; destroy?: () => Promise<void> };
        (data: Buffer): Promise<{ text: string }>;
      };

      const PDFParseClass = pdfParseModule.PDFParse;
      if (PDFParseClass) {
        const parser = new PDFParseClass(new Uint8Array(buffer));
        try {
          const data = await parser.getText();
          return data.text ?? '';
        } finally {
          await parser.destroy?.().catch(() => undefined);
        }
      }

      const data = await pdfParseModule(buffer);
      return data.text ?? '';
    }

    // Fallback: try as text
    return buffer.toString('utf-8');
  }

  private chunkText(text: string): string[] {
    const chunks: string[] = [];
    let start = 0;
    while (start < text.length) {
      const end = Math.min(start + CHUNK_SIZE, text.length);
      const chunk = text.slice(start, end).trim();
      if (chunk.length > 50) {
        chunks.push(chunk);
      }
      start += CHUNK_SIZE - CHUNK_OVERLAP;
    }
    return chunks;
  }

  private async embedText(text: string, apiKey: string): Promise<number[]> {
    const response = await fetch('https://api.mistral.ai/v1/embeddings', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'mistral-embed',
        input: text.slice(0, 8000),
      }),
    });

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`MISTRAL_EMBED_${response.status}: ${detail.slice(0, 200)}`);
    }

    const payload = (await response.json()) as EmbeddingResponse;
    const embedding = payload.data?.[0]?.embedding;
    if (!embedding || !Array.isArray(embedding)) {
      throw new Error('Invalid embedding response');
    }
    return embedding;
  }

  private async pineconeUpsert(vectors: Array<{ id: string; values: number[]; metadata: Record<string, unknown> }>, namespace: string): Promise<void> {
    const url = `${this.pineconeHost}/vectors/upsert`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Api-Key': this.pineconeApiKey,
        'Content-Type': 'application/json',
        'X-Pinecone-API-Version': '2025-01',
      },
      body: JSON.stringify({
        vectors,
        namespace,
      }),
    });

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`PINECONE_UPSERT_${response.status}: ${detail.slice(0, 200)}`);
    }
  }

  private async pineconeDelete(ids: string[], namespace: string): Promise<void> {
    const url = `${this.pineconeHost}/vectors/delete`;
    await fetch(url, {
      method: 'POST',
      headers: {
        'Api-Key': this.pineconeApiKey,
        'Content-Type': 'application/json',
        'X-Pinecone-API-Version': '2025-01',
      },
      body: JSON.stringify({
        ids,
        namespace,
      }),
    });
  }

  async listDocs(organizationId: string) {
    return this.prisma.knowledgeDoc.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, sourceType: true, status: true, chunkCount: true, createdAt: true, error: true },
    });
  }

  async deleteDoc(organizationId: string, docId: string) {
    const doc = await this.prisma.knowledgeDoc.findFirst({
      where: { id: docId, organizationId },
    });
    if (!doc) {
      throw new Error('DOC_NOT_FOUND');
    }

    // Delete from Pinecone (per-organization namespace)
    const chunks = await this.prisma.knowledgeChunk.findMany({
      where: { docId },
      select: { pineconeId: true },
    });
    const pineconeIds = chunks.map((c) => c.pineconeId).filter(Boolean) as string[];
    if (pineconeIds.length > 0) {
      await this.pineconeDelete(pineconeIds, namespaceFor(doc.organizationId));
    }

    // Delete from local DB
    await this.prisma.knowledgeChunk.deleteMany({ where: { docId } });
    await this.prisma.knowledgeDoc.delete({ where: { id: docId } });
    return { success: true };
  }
}