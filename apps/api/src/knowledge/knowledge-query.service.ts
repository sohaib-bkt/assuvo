import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Sprint 10 — RAG query service for live call retrieval using Pinecone.
 * Used by Vapi function calling to fetch relevant knowledge chunks.
 */
export interface KnowledgeChunkResult {
  content: string;
  score: number;
  docName: string;
  chunkIndex: number;
  metadata?: Record<string, unknown>;
}

interface PineconeQueryResponse {
  matches?: Array<{
    id: string;
    score: number;
    metadata?: Record<string, unknown>;
    values?: number[];
  }>;
  namespace?: string;
  usage?: { readUnits: number };
}

@Injectable()
export class KnowledgeQueryService {
  private readonly logger = new Logger(KnowledgeQueryService.name);
  private readonly pineconeApiKey: string;
  private readonly pineconeHost: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.pineconeApiKey = this.config.getOrThrow<string>('PINECONE_API_KEY');
    this.pineconeHost = this.config.getOrThrow<string>('PINECONE_HOST');
  }

  async query(
    organizationId: string,
    question: string,
    topK = 3,
  ): Promise<KnowledgeChunkResult[]> {
    const apiKey = this.config.get<string>('MISTRAL_API_KEY');
    if (!apiKey) {
      this.logger.warn('[knowledge-query] MISTRAL_API_KEY missing');
      return [];
    }

    const embedding = await this.embedText(question, apiKey);
    if (!embedding) {
      return [];
    }

    try {
      const url = `${this.pineconeHost}/query`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Api-Key': this.pineconeApiKey,
          'Content-Type': 'application/json',
          'X-Pinecone-API-Version': '2025-01',
        },
        body: JSON.stringify({
          vector: embedding,
          topK,
          // Per-organization namespace: one org can never see another's vectors.
          namespace: `assuvo-kb-${organizationId}`,
          filter: { organizationId: { $eq: organizationId } },
          includeMetadata: true,
          includeValues: false,
        }),
      });

      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`PINECONE_QUERY_${response.status}: ${detail.slice(0, 200)}`);
      }

      const payload = (await response.json()) as PineconeQueryResponse;
      const matches = payload.matches ?? [];

      // Enrich with doc names from local DB (scoped to the caller's org)
      const pineconeIds = matches.map((m) => m.id);
      const localChunks = await this.prisma.knowledgeChunk.findMany({
        where: { pineconeId: { in: pineconeIds }, organizationId },
        include: { doc: { select: { name: true } } },
      });
      const chunkMap = new Map(localChunks.map((c) => [c.pineconeId, c]));

      return matches.map((match) => {
        const local = chunkMap.get(match.id);
        return {
          content: (match.metadata?.content as string) ?? '',
          score: match.score ?? 0,
          docName: local?.doc?.name ?? (match.metadata?.docId as string) ?? 'Unknown',
          chunkIndex: local?.chunkIndex ?? (match.metadata?.chunkIndex as number) ?? 0,
          metadata: match.metadata,
        };
      });
    } catch (error) {
      this.logger.error(`[knowledge-query] org=${organizationId}: ${(error as Error).message}`);
      return [];
    }
  }

  private async embedText(text: string, apiKey: string): Promise<number[] | null> {
    try {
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
        return null;
      }

      const payload = (await response.json()) as { data?: Array<{ embedding: number[] }> };
      return payload.data?.[0]?.embedding ?? null;
    } catch {
      return null;
    }
  }
}