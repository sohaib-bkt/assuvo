import { Inject, Injectable, Logger } from '@nestjs/common';
import { readFile } from 'fs/promises';
import {
  ApplicationStatus,
  DocumentStatus,
  OcrStatus,
  VerificationStatus,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { OCR_PROVIDER, OcrAnalysisInput, OcrProvider } from './ocr/ocr.provider';
import { hasValidMagicBytes } from './ocr/ocr.providers';
import { ConsistencyService } from './consistency.service';

export const AUTO_VALIDATION_THRESHOLD = 90;

export interface SecurityScanResult {
  passed: boolean;
  reason?: string;
}

/**
 * Sprint 6 — antivirus -> OCR extraction -> confidence score -> auto pre-validation.
 *
 * The broker keeps the final decision: an auto-validated document is still
 * reviewable (reject flips it back), and anything under the 90% threshold is
 * only FLAGGED for manual attention.
 */
@Injectable()
export class DocumentVerificationService {
  private readonly logger = new Logger(DocumentVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly consistency: ConsistencyService,
    @Inject(OCR_PROVIDER) private readonly ocrProvider: OcrProvider,
  ) {}

  async verify(documentId: string): Promise<void> {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: { verification: true },
    });
    if (!document) {
      return;
    }

    try {
      await this.prisma.document.update({
        where: { id: document.id },
        data: { ocrStatus: OcrStatus.RUNNING },
      });

      // 1. Security scan (magic bytes vs declared type; blocks executables).
      const buffer = await this.readFile(document.url);
      if (!buffer) {
        await this.recordFailure(document.id, 'Fichier introuvable sur le stockage.');
        return;
      }
      const scan = this.securityScan(buffer, document.contentType);
      if (!scan.passed) {
        await this.recordFailure(document.id, scan.reason ?? 'Fichier rejeté par le contrôle de sécurité.');
        return;
      }

      // 2. OCR / extraction (originalName = real client filename, not the
      // requirement label stored in `name`).
      const analysis = await this.ocrProvider.analyze({
        buffer,
        mimetype: document.contentType,
        originalName: document.originalName ?? document.name,
        requirementName: document.requirementName,
      } satisfies OcrAnalysisInput);

      await this.prisma.documentExtraction.upsert({
        where: { documentId: document.id },
        create: {
          documentId: document.id,
          provider: analysis.provider,
          rawText: analysis.rawText,
          fields: analysis.fields,
          warnings: analysis.warnings,
        },
        update: {
          provider: analysis.provider,
          rawText: analysis.rawText,
          fields: analysis.fields,
          warnings: analysis.warnings,
        },
      });

      // 3. Confidence score + auto pre-validation rule.
      const autoValidated = analysis.confidence >= AUTO_VALIDATION_THRESHOLD;
      const status = autoValidated ? VerificationStatus.PASSED : VerificationStatus.FLAGGED;
      const reasons: string[] = [];
      if (autoValidated) {
        reasons.push(`Score de confiance ${analysis.confidence}% ≥ ${AUTO_VALIDATION_THRESHOLD}%.`);
      } else if (analysis.warnings.length > 0) {
        reasons.push(...analysis.warnings);
      } else {
        reasons.push(`Score de confiance ${analysis.confidence}% < ${AUTO_VALIDATION_THRESHOLD}%.`);
      }

      await this.prisma.documentVerification.upsert({
        where: { documentId: document.id },
        create: {
          documentId: document.id,
          status,
          confidenceScore: analysis.confidence,
          reasons,
          autoValidated,
        },
        update: {
          status,
          confidenceScore: analysis.confidence,
          reasons,
          autoValidated,
        },
      });

      await this.prisma.document.update({
        where: { id: document.id },
        data: {
          ocrStatus: OcrStatus.DONE,
          ...(autoValidated && document.status === DocumentStatus.RECEIVED
            ? { status: DocumentStatus.VALIDATED }
            : {}),
        },
      });

      this.logger.log(
        `[document-verification] doc=${document.id} provider=${analysis.provider} score=${analysis.confidence}% auto=${autoValidated}`,
      );

      // Sprint 7: re-run the dossier-wide cross-check after every extraction.
      await this.consistency.check(document.applicationId).catch((error) => {
        this.logger.error(
          `[consistency] app=${document.applicationId} failed: ${(error as Error).message}`,
        );
      });

      // Sprint 7: auto-validated documents advance the dossier pipeline
      // (all validated → AWAITING_VALIDATION; any rejected → DOCUMENTS_PENDING).
      await this.advanceDossierAfterVerification(document.applicationId).catch((error) => {
        this.logger.error(
          `[dossier] app=${document.applicationId} recompute failed: ${(error as Error).message}`,
        );
      });
    } catch (error) {
      this.logger.error(
        `[document-verification] doc=${document.id} failed: ${(error as Error).message}`,
      );
      await this.recordFailure(document.id, "Erreur pendant l'analyse automatique du document.").catch(
        () => undefined,
      );
    }
  }

  /** Magic-bytes check: declared type must match real content; executables always rejected. */
  securityScan(buffer: Buffer, contentType: string): SecurityScanResult {
    if (!hasValidMagicBytes(buffer, contentType)) {
      return {
        passed: false,
        reason: 'Type de fichier incohérent ou non autorisé (contrôle antivirus).',
      };
    }
    return { passed: true };
  }

  /**
   * Mirrors the dossier-wide recompute from ApplicationsService so the
   * auto-verification pipeline can advance the dossier without creating a
   * circular module dependency (ApplicationsModule imports DocumentsModule).
   */
  private async advanceDossierAfterVerification(applicationId: string): Promise<void> {
    const application = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: { documents: { select: { status: true } } },
    });
    if (!application || application.documents.length === 0) {
      return;
    }
    if (
      application.status !== ApplicationStatus.DOCUMENTS_RECEIVED &&
      application.status !== ApplicationStatus.AWAITING_VALIDATION &&
      application.status !== ApplicationStatus.DOCUMENTS_PENDING
    ) {
      return;
    }

    const hasRejected = application.documents.some((d) => d.status === DocumentStatus.REJECTED);
    const allValidated = application.documents.every((d) => d.status === DocumentStatus.VALIDATED);

    let next: ApplicationStatus | null = null;
    if (hasRejected) {
      next = ApplicationStatus.DOCUMENTS_PENDING;
    } else if (allValidated) {
      next = ApplicationStatus.AWAITING_VALIDATION;
    }

    if (next && next !== application.status) {
      await this.prisma.application.update({
        where: { id: applicationId },
        data: { status: next },
      });
      this.logger.log(
        `[dossier] app=${applicationId} advanced ${application.status} → ${next} after auto-validation`,
      );
    }
  }

  private async recordFailure(documentId: string, reason: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.document.update({
        where: { id: documentId },
        data: { ocrStatus: OcrStatus.FAILED },
      }),
      this.prisma.documentVerification.upsert({
        where: { documentId },
        create: {
          documentId,
          status: VerificationStatus.FAILED,
          confidenceScore: 0,
          reasons: [reason],
          autoValidated: false,
        },
        update: {
          status: VerificationStatus.FAILED,
          confidenceScore: 0,
          reasons: [reason],
          autoValidated: false,
        },
      }),
    ]);
  }

  private async readFile(url: string): Promise<Buffer | null> {
    // url format: `/files/<key>` (local driver). Extract the key.
    const key = url.replace(/^\/files\//, '');
    try {
      return await readFile(this.storage.absolutePath(key));
    } catch {
      return null;
    }
  }
}
