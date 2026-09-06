import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  VoiceCallProvider,
  VoiceProviderNotConfiguredError,
  VOICE_CALL_PROVIDER,
} from './voice.provider';
import { PrismaService } from '../prisma/prisma.service';
import { CallMessageRole, CallStatus, LeadStatus } from '../generated/prisma/client';
import { LeadScoreService } from '../scoring/lead-score.service';
import { CallSummaryService } from '../scoring/call-summary.service';
import { CallQualityService } from '../scoring/call-quality.service';
import { OutboundWebhookService } from '../webhooks/outbound-webhook.service';

interface VapiEventPayload {
  id?: string;
  status?: string;
  messages?: unknown[];
  call?: { id?: string };
}

@Injectable()
export class VoiceService {
  private readonly logger = new Logger(VoiceService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(VOICE_CALL_PROVIDER) private readonly provider: VoiceCallProvider,
    private readonly leadScore: LeadScoreService,
    private readonly callSummary: CallSummaryService,
    private readonly callQuality: CallQualityService,
    private readonly outboundWebhooks: OutboundWebhookService,
  ) {}

  async startOutboundCall(leadId: string, organizationId: string): Promise<void> {
    const lead = await this.prisma.lead.findFirst({
      where: { id: leadId, organizationId },
      include: { organization: true },
    });
    if (!lead) {
      this.logger.warn(`[voice] lead not found: ${leadId}`);
      return;
    }
    if (!lead.phone) {
      this.logger.warn(`[voice] lead ${leadId} has no phone, skipping call`);
      await this.updateLeadStatus(leadId, LeadStatus.HUMAN_REVIEW);
      return;
    }

    const assistantId = lead.organization.vapiAssistantId?.trim() || '';
    const apiKey = lead.organization.vapiApiKey?.trim() || '';
    const callerNumber = lead.organization.twilioNumber?.trim() || null;

    const call = await this.prisma.call.create({
      data: {
        direction: 'OUTBOUND',
        status: CallStatus.INITIATED,
        leadId,
        organizationId,
        phoneNumber: lead.phone,
      },
    });

    if (!apiKey || !assistantId) {
      await this.prisma.call.update({
        where: { id: call.id },
        data: { status: CallStatus.SKIPPED },
      });
      this.logger.warn(
        `[voice] org ${organizationId} missing Vapi credentials, call skipped (lead=${leadId}). ` +
          'Set vapiApiKey + vapiAssistantId on the organization to enable calls.',
      );
      return;
    }

    try {
      const { vapiCallId } = await this.provider.initiateCall({
        apiKey,
        phoneNumber: lead.phone,
        callerNumber,
        assistantId,
        metadata: { leadId, organizationId, callId: call.id },
      });

      await this.prisma.call.update({
        where: { id: call.id },
        data: { status: CallStatus.RINGING, vapiCallId: vapiCallId || null, startedAt: new Date() },
      });
      await this.updateLeadStatus(leadId, LeadStatus.CONTACTED);
      this.logger.log(`[voice] outbound call initiated for lead=${leadId} vapi=${vapiCallId || '-'}`);
    } catch (error) {
      if (error instanceof VoiceProviderNotConfiguredError) {
        await this.prisma.call.update({
          where: { id: call.id },
          data: { status: CallStatus.SKIPPED },
        });
        this.logger.warn(
          `[voice] no Vapi credentials configured, call skipped (lead=${leadId}). ` +
            'Set vapiApiKey + vapiAssistantId on the organization to enable real calls.',
        );
        return;
      }
      await this.prisma.call.update({
        where: { id: call.id },
        data: { status: CallStatus.FAILED, endedAt: new Date() },
      });
      this.logger.error(`[voice] call failed for lead=${leadId}: ${(error as Error).message}`);
    }
  }

  async handleVapiWebhook(payload: Record<string, unknown>): Promise<void> {
    const payloadEvent = payload as VapiEventPayload;
    const vapiCallId = payloadEvent.id ?? payloadEvent.call?.id;
    if (!vapiCallId) {
      this.logger.debug('[voice] vapi webhook without call id, ignoring');
      return;
    }

    const call = await this.prisma.call.findFirst({
      where: { vapiCallId },
      include: { lead: true },
    });
    if (!call) {
      this.logger.warn(`[voice] vapi webhook for unknown call: ${vapiCallId}`);
      return;
    }

    const status = this.mapStatus(payloadEvent.status);

    if (this.isTerminal(status)) {
      const transcript = (payloadEvent.messages as unknown[])?.length
        ? payloadEvent.messages
        : undefined;
      const data: Record<string, unknown> = {
        status,
        endedAt: this.isTerminal(status) ? new Date() : undefined,
      };
      if (transcript) {
        data.transcript = transcript;
        await this.storeMessages(call.id, transcript);
      }
      await this.prisma.call.update({ where: { id: call.id }, data });
      if (status === CallStatus.COMPLETED && call.leadId) {
        await this.updateLeadStatus(call.leadId, LeadStatus.QUALIFIED);
        await this.leadScore.computeForLead(call.leadId).catch(() => undefined);
        await this.callSummary.summarizeCall(call.id).catch(() => undefined);
        await this.callQuality.analyzeCall(call.id).catch(() => undefined);
        await this.outboundWebhooks
          .emit(call.organizationId, 'call.completed', {
            callId: call.id,
            leadId: call.leadId,
            applicationId: call.applicationId ?? null,
            durationSeconds:
              call.startedAt != null
                ? Math.round(
                    ((data.endedAt as Date).getTime() - call.startedAt.getTime()) /
                      1000,
                  )
                : null,
          })
          .catch(() => undefined);
      }
      return;
    }

    await this.prisma.call.update({ where: { id: call.id }, data: { status } });
  }

  private mapStatus(raw?: string): CallStatus {
    switch (raw) {
      case 'ringing':
        return CallStatus.RINGING;
      case 'in-progress':
      case 'forwarding':
        return CallStatus.ANSWERED;
      case 'completed':
      case 'ended':
        return CallStatus.COMPLETED;
      case 'failed':
      case 'canceled':
        return CallStatus.FAILED;
      default:
        return CallStatus.RINGING;
    }
  }

  private isTerminal(status: CallStatus): boolean {
    return status === CallStatus.COMPLETED || status === CallStatus.FAILED;
  }

  private async storeMessages(callId: string, transcript: unknown[]): Promise<void> {
    const messages = transcript
      .filter((m): m is Record<string, unknown> => typeof m === 'object' && m !== null)
      .filter((m) => typeof m.content === 'string' && m.content.trim().length > 0)
      .map((m) => ({
        callId,
        role: String(m.role).toUpperCase().includes('CUSTOMER')
          ? CallMessageRole.CUSTOMER
          : CallMessageRole.AGENT,
        content: m.content as string,
      }));
    if (messages.length === 0) {
      return;
    }
    await this.prisma.callMessage.createMany({ data: messages });
  }

  private async updateLeadStatus(leadId: string, status: LeadStatus): Promise<void> {
    await this.prisma.lead.update({
      where: { id: leadId },
      data: { status },
    });
  }
}