import { Injectable, Logger } from '@nestjs/common';
import { ApplicationStatus, AuditAction, FollowUpChannel } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { VoiceService } from '../voice/voice.service';
import { AuditService } from '../audit/audit.service';
import { LeadScoreService } from '../scoring/lead-score.service';

/** Sequenced reminder policy (Sprint 7): hours after last activity → channel. */
export const FOLLOW_UP_STAGES = [
  { stage: 1, afterHours: 24, channel: FollowUpChannel.SMS },
  { stage: 2, afterHours: 48, channel: FollowUpChannel.EMAIL },
  { stage: 3, afterHours: 96, channel: FollowUpChannel.CALL },
] as const;

const INCOMPLETE_STATUSES: readonly ApplicationStatus[] = [
  ApplicationStatus.DOCUMENTS_PENDING,
];

/**
 * Sends the highest not-yet-sent stage whose delay has elapsed for each
 * incomplete dossier. Idempotent via FollowUpLog rows; stops when the client
 * completes the dossier (status leaves DOCUMENTS_PENDING) or all stages fired.
 */
@Injectable()
export class FollowUpService {
  private readonly logger = new Logger(FollowUpService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly voice: VoiceService,
    private readonly audit: AuditService,
    private readonly leadScore: LeadScoreService,
  ) {}

  async scan(): Promise<{ scanned: number; sent: number }> {
    const applications = await this.prisma.application.findMany({
      where: {
        status: { in: [...INCOMPLETE_STATUSES] },
        secureLinks: { some: {} },
      },
      include: {
        lead: true,
        followUps: { orderBy: { stage: 'desc' as const }, take: 1 },
      },
    });

    let sent = 0;
    for (const application of applications) {
      try {
        if (await this.maybeSend(application)) {
          sent += 1;
        }
      } catch (error) {
        this.logger.error(
          `[follow-up] app=${application.id}: ${(error as Error).message}`,
        );
      }
    }

    this.logger.log(`[follow-up] scanned=${applications.length} sent=${sent}`);
    return { scanned: applications.length, sent };
  }

  private async maybeSend(application: {
    id: string;
    organizationId: string;
    updatedAt: Date;
    lead: { id: string; firstName: string | null; phone: string | null; email: string | null } | null;
    followUps: Array<{ stage: number }>;
  }): Promise<boolean> {
    const lastStage = application.followUps[0]?.stage ?? 0;
    const nextStage = FOLLOW_UP_STAGES.find((s) => s.stage > lastStage);
    if (!nextStage || !application.lead) {
      return false;
    }

    const staleHours = (Date.now() - application.updatedAt.getTime()) / 3_600_000;
    if (staleHours < nextStage.afterHours) {
      return false;
    }

    const firstName = application.lead.firstName ?? '';
    const link = await this.latestLink(application.id);
    const body = this.messageFor(nextStage.channel, firstName, link);

    let deliveryNote = 'sent';
    if (nextStage.channel === FollowUpChannel.CALL) {
      await this.voice.startOutboundCall(application.lead.id, application.organizationId);
    } else {
      const result = await this.notifications.sendReminder({
        phone: application.lead.phone,
        email: application.lead.email,
        subject: 'Votre dossier Assuvo attend des documents',
        body,
        organizationId: application.organizationId,
      });
      deliveryNote =
        nextStage.channel === FollowUpChannel.SMS
          ? `sms:${result.sms}`
          : `email:${result.email}`;
    }

    await this.prisma.$transaction([
      this.prisma.followUpLog.create({
        data: {
          applicationId: application.id,
          channel: nextStage.channel,
          stage: nextStage.stage,
          message: deliveryNote,
        },
      }),
      // Touch the dossier so a failed/skipped delivery does not immediately re-fire.
      this.prisma.application.update({
        where: { id: application.id },
        data: { updatedAt: new Date() },
      }),
    ]);

    await this.audit
      .log({
        organizationId: application.organizationId,
        applicationId: application.id,
        action: AuditAction.FOLLOW_UP_SENT,
        entityType: 'Application',
        entityId: application.id,
        metadata: { stage: nextStage.stage, channel: nextStage.channel, delivery: deliveryNote },
      })
      .catch(() => undefined);

    if (application.lead?.id) {
      await this.leadScore.computeForLead(application.lead.id).catch(() => undefined);
    }

    this.logger.log(
      `[follow-up] app=${application.id} stage=${nextStage.stage} ${nextStage.channel} (${deliveryNote})`,
    );
    return true;
  }

  private async latestLink(applicationId: string): Promise<string | null> {
    const link = await this.prisma.secureLink.findFirst({
      where: { applicationId },
      orderBy: { createdAt: 'desc' as const },
    });
    return link ? `/client/${link.token}` : null;
  }

  private messageFor(channel: FollowUpChannel, firstName: string, linkPath: string | null): string {
    const base = `Bonjour ${firstName}, `;
    const suffix = linkPath
      ? ` Votre lien sécurisé : ${linkPath}`
      : " Contactez votre courtier pour recevoir un nouveau lien.";
    if (channel === FollowUpChannel.SMS) {
      return `${base}il vous reste des documents à déposer pour finaliser votre assurance.${suffix}`;
    }
    return `${base}votre dossier d'assurance est incomplet depuis quelques jours. Merci de déposer les documents manquants depuis votre page client.${suffix}`;
  }
}
