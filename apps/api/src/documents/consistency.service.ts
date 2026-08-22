import { Injectable, Logger } from '@nestjs/common';
import { AuditAction } from '../generated/prisma/client';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

export interface ConsistencyIssue {
  severity: 'ERROR' | 'WARNING' | 'INFO';
  field: string;
  message: string;
}

export interface ConsistencyReport {
  issues: ConsistencyIssue[];
  checkedCount: number;
}

interface ExtractedDoc {
  documentName: string;
  fields: Record<string, unknown>;
}

/** Accent/case-insensitive comparison key. */
function norm(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function normalizePlate(plate: string): string {
  return plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function nameTokens(value: string): Set<string> {
  return new Set(norm(value).split(/[\s-]+/).filter((t) => t.length > 2));
}

/**
 * Sprint 7 — cross-checks OCR-extracted fields across a dossier:
 * plates must agree between documents and with the declared vehicle,
 * extracted holder names should match the lead identity.
 */
@Injectable()
export class ConsistencyService {
  private readonly logger = new Logger(ConsistencyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async check(applicationId: string): Promise<ConsistencyReport> {
    const application = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: {
        lead: true,
        documents: { include: { extraction: true }, orderBy: { createdAt: 'asc' as const } },
      },
    });
    if (!application) {
      return { issues: [], checkedCount: 0 };
    }

    const docs: ExtractedDoc[] = application.documents
      .filter((d) => d.extraction?.fields)
      .map((d) => ({
        documentName: d.requirementName ?? d.name,
        fields: (d.extraction!.fields ?? {}) as Record<string, unknown>,
      }));

    const issues: ConsistencyIssue[] = [];
    const formData = (application.formData ?? {}) as {
      vehicle?: { licensePlate?: string };
    };
    const declaredPlate = formData.vehicle?.licensePlate;

    // 1. Immatriculation : cohérence entre documents + avec le véhicule déclaré.
    const plates = docs
      .map((d) => ({ doc: d.documentName, plate: d.fields['immatriculation'] }))
      .filter((p): p is { doc: string; plate: string } => typeof p.plate === 'string');
    for (let i = 1; i < plates.length; i += 1) {
      if (normalizePlate(plates[i].plate) !== normalizePlate(plates[0].plate)) {
        issues.push({
          severity: 'ERROR',
          field: 'immatriculation',
          message: `Immatriculation différente entre « ${plates[0].doc} » (${plates[0].plate}) et « ${plates[i].doc} » (${plates[i].plate}).`,
        });
      }
    }
    if (declaredPlate && plates.length > 0) {
      if (!plates.some((p) => normalizePlate(p.plate) === normalizePlate(declaredPlate))) {
        issues.push({
          severity: 'ERROR',
          field: 'immatriculation',
          message: `L'immatriculation déclarée (${declaredPlate}) ne figure sur aucun document.`,
        });
      }
    }

    // 2. Titulaire : le nom extrait doit correspondre au lead.
    const leadFirst = norm(application.lead?.firstName ?? '');
    const leadLast = norm(application.lead?.lastName ?? '');
    if ((leadFirst || leadLast) && docs.length > 0) {
      const expected = [...nameTokens(`${leadFirst} ${leadLast}`)].filter(Boolean);
      let nameSeenOnAnyDoc = false;
      for (const doc of docs) {
        const titulaire = doc.fields['titulaire'];
        if (typeof titulaire !== 'string') {
          continue;
        }
        nameSeenOnAnyDoc = true;
        const tokens = nameTokens(titulaire);
        const overlap = expected.filter((token) => tokens.has(token)).length;
        if (expected.length > 0 && overlap === 0) {
          issues.push({
            severity: 'WARNING',
            field: 'titulaire',
            message: `Le nom « ${titulaire.trim()} » sur « ${doc.documentName} » ne correspond pas au client (${application.lead?.firstName} ${application.lead?.lastName}).`,
          });
        }
      }
      if (!nameSeenOnAnyDoc && docs.length >= 2) {
        issues.push({
          severity: 'INFO',
          field: 'titulaire',
          message:
            "Aucun nom de titulaire extrait des documents : vérification d'identité manuelle recommandée.",
        });
      }
    }

    const report: ConsistencyReport = {
      issues,
      checkedCount: docs.length,
    };
    const issuesJson = issues as unknown as Prisma.InputJsonValue;

    await this.prisma.consistencyCheck.upsert({
      where: { applicationId },
      create: { applicationId, issues: issuesJson, checkedCount: report.checkedCount },
      update: { issues: issuesJson, checkedCount: report.checkedCount },
    });

    await this.audit
      .log({
        organizationId: application.organizationId,
        applicationId,
        action: AuditAction.CONSISTENCY_CHECKED,
        entityType: 'Application',
        entityId: applicationId,
        metadata: { issueCount: issues.length, checkedCount: report.checkedCount },
      })
      .catch(() => undefined);

    this.logger.log(
      `[consistency] app=${applicationId} docs=${report.checkedCount} issues=${issues.length}`,
    );

    return report;
  }
}
