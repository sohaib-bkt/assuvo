import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { AuditAction } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditInput {
  organizationId: string;
  applicationId?: string | null;
  userId?: string | null;
  action: AuditAction;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
}

/**
 * Append-only activity journal per organization (Sprint 5).
 * Failures are logged but never break the business action being audited.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          organizationId: input.organizationId,
          applicationId: input.applicationId ?? null,
          userId: input.userId ?? null,
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId,
          metadata: (input.metadata ?? undefined) as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      this.logger.error(`[audit] failed to record ${input.action}: ${(error as Error).message}`);
    }
  }

  listForApplication(organizationId: string, applicationId: string) {
    return this.prisma.auditLog.findMany({
      where: { organizationId, applicationId },
      orderBy: { createdAt: 'desc' },
    });
  }
}
