import { Injectable, Logger } from '@nestjs/common';
import { ApplicationStatus, DocumentStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface ScoreFactors {
  callAnswered: boolean;
  callDurationBonus: number;
  linkUsed: boolean;
  documentsSubmitted: number;
  dossierComplete: boolean;
  statusProgress: number;
  stalenessPenalty: number;
}

/**
 * Sprint 8 — behavior-based lead score (0..100), recomputed on key events:
 * end of AI call, document upload / status change, follow-up sent.
 *
 * Signals (weights):
 *  - answered AI call ................ +25 (+ up to 10 for long calls)
 *  - secure link opened/used ......... +15
 *  - documents submitted ............. +4 each (max 20)
 *  - full required set received ...... +10
 *  - pipeline progress ............... +10 (AWAITING_VALIDATION) .. +20 (PAID+)
 *  - inactivity > 7 days ............. -15
 */
@Injectable()
export class LeadScoreService {
  private readonly logger = new Logger(LeadScoreService.name);

  constructor(private readonly prisma: PrismaService) {}

  async computeForLead(leadId: string): Promise<number | null> {
    const lead = await this.prisma.lead.findUnique({
      where: { id: leadId },
      include: {
        application: {
          include: {
            documents: true,
            followUps: true,
          },
        },
        calls: { orderBy: { createdAt: 'desc' as const }, take: 5 },
        score: true,
      },
    });
    if (!lead) {
      return null;
    }

    const application: {
      status: ApplicationStatus;
      updatedAt: Date;
      documents: Array<{ status: DocumentStatus }>;
      followUps: unknown[];
    } | null = lead.application;
    const factors = this.evaluate(lead.calls, application);

    let score =
      (factors.callAnswered ? 25 : 0) +
      factors.callDurationBonus +
      (factors.linkUsed ? 15 : 0) +
      Math.min(factors.documentsSubmitted * 4, 20) +
      (factors.dossierComplete ? 10 : 0) +
      factors.statusProgress -
      factors.stalenessPenalty;
    score = Math.max(0, Math.min(100, score));

    await this.prisma.leadScore.upsert({
      where: { leadId },
      create: {
        leadId,
        score,
        factors: factors as unknown as Record<string, number | boolean>,
      },
      update: {
        score,
        factors: factors as unknown as Record<string, number | boolean>,
      },
    });

    this.logger.log(`[lead-score] lead=${leadId} score=${score}`);
    return score;
  }

  private evaluate(
    calls: Array<{ status: string; startedAt: Date | null; endedAt: Date | null }>,
    application: {
      status: ApplicationStatus;
      updatedAt: Date;
      documents: Array<{ status: DocumentStatus }>;
      followUps: unknown[];
    } | null,
  ): ScoreFactors {
    const lastCall = calls[0];
    const durationSec =
      lastCall?.startedAt && lastCall?.endedAt
        ? Math.round((lastCall.endedAt.getTime() - lastCall.startedAt.getTime()) / 1000)
        : 0;

    const docs = application?.documents ?? [];
    const validatedOrReceived = docs.filter((d) => d.status !== DocumentStatus.REJECTED).length;

    const statusProgress =
      application === null
        ? 0
        : application.status === ApplicationStatus.AWAITING_VALIDATION ||
            application.status === ApplicationStatus.VALIDATED
          ? 10
          : (['PAID', 'CONTRACT_SENT', 'COMPLETED'] as const).includes(
                application.status as 'PAID' | 'CONTRACT_SENT' | 'COMPLETED',
              )
            ? 20
            : 0;

    const daysSinceActivity = application
      ? (Date.now() - application.updatedAt.getTime()) / 86_400_000
      : (Date.now() - (lastCall?.startedAt?.getTime() ?? Date.now())) / 86_400_000;

    return {
      callAnswered: Boolean(lastCall && lastCall.status === 'COMPLETED' && durationSec >= 20),
      callDurationBonus: Math.min(Math.floor(durationSec / 60), 2) * 5,
      // Link usage: any submitted document proves the client visited the page.
      linkUsed: docs.length > 0,
      documentsSubmitted: validatedOrReceived,
      dossierComplete:
        Boolean(application) &&
        docs.length > 0 &&
        docs.every((d) => d.status === DocumentStatus.VALIDATED),
      statusProgress,
      stalenessPenalty: daysSinceActivity > 7 ? 15 : 0,
    };
  }
}
