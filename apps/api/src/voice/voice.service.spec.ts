import { Test } from '@nestjs/testing';
import { VoiceService } from './voice.service';
import { PrismaService } from '../prisma/prisma.service';
import { VOICE_CALL_PROVIDER, VoiceProviderNotConfiguredError } from './voice.provider';
import { CallStatus, LeadStatus } from '../generated/prisma/client';
import { LeadScoreService } from '../scoring/lead-score.service';
import { CallSummaryService } from '../scoring/call-summary.service';
import { CallQualityService } from '../scoring/call-quality.service';
import { OutboundWebhookService } from '../webhooks/outbound-webhook.service';

describe('VoiceService', () => {
  let service: VoiceService;

  const prisma = {
    lead: {
      findFirst: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
    call: {
      create: jest.fn().mockResolvedValue({ id: 'call-1' }),
      update: jest.fn().mockResolvedValue({}),
      findFirst: jest.fn(),
    },
    callMessage: {
      createMany: jest.fn().mockResolvedValue({ count: 2 }),
    },
  };

  const provider = {
    initiateCall: jest.fn().mockResolvedValue({ vapiCallId: 'vapi-123' }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        VoiceService,
        { provide: PrismaService, useValue: prisma },
        { provide: VOICE_CALL_PROVIDER, useValue: provider },
        { provide: LeadScoreService, useValue: { computeForLead: jest.fn().mockResolvedValue(undefined) } },
        { provide: CallSummaryService, useValue: { summarizeCall: jest.fn().mockResolvedValue(undefined) } },
        { provide: CallQualityService, useValue: { analyzeCall: jest.fn().mockResolvedValue(undefined) } },
        {
          provide: OutboundWebhookService,
          useValue: { emit: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = moduleRef.get(VoiceService);
  });

  describe('startOutboundCall', () => {
    it('initiates the call and marks the lead as contacted', async () => {
      prisma.lead.findFirst.mockResolvedValue({
        id: 'lead-1',
        phone: '+33612345678',
        organization: { twilioNumber: '+3312345678', vapiAssistantId: 'assistant-1', vapiApiKey: 'key-1' },
      });

      await service.startOutboundCall('lead-1', 'org-1');

      expect(prisma.call.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: CallStatus.INITIATED }) }),
      );
      expect(provider.initiateCall).toHaveBeenCalledWith(
        expect.objectContaining({
          apiKey: 'key-1',
          phoneNumber: '+33612345678',
          callerNumber: '+3312345678',
          assistantId: 'assistant-1',
        }),
      );
      expect(prisma.call.update).toHaveBeenCalledWith({
        where: { id: 'call-1' },
        data: expect.objectContaining({ status: CallStatus.RINGING, vapiCallId: 'vapi-123' }),
      });
      expect(prisma.lead.update).toHaveBeenCalledWith({
        where: { id: 'lead-1' },
        data: { status: LeadStatus.CONTACTED },
      });
    });

    it('skips the call when the voice provider is not configured', async () => {
      prisma.lead.findFirst.mockResolvedValue({
        id: 'lead-1',
        phone: '+33612345678',
        organization: { twilioNumber: null, vapiAssistantId: null, vapiApiKey: null },
      });
      const notConfigured = new VoiceProviderNotConfiguredError();
      provider.initiateCall.mockRejectedValueOnce(notConfigured);

      await service.startOutboundCall('lead-1', 'org-1');

      expect(prisma.call.update).toHaveBeenCalledWith({
        where: { id: 'call-1' },
        data: expect.objectContaining({ status: CallStatus.SKIPPED }),
      });
    });

    it('skips the call when the org has no vapi api key', async () => {
      prisma.lead.findFirst.mockResolvedValue({
        id: 'lead-1',
        phone: '+33612345678',
        organization: { twilioNumber: '+3312345678', vapiAssistantId: 'assistant-1', vapiApiKey: null },
      });

      await service.startOutboundCall('lead-1', 'org-1');

      expect(provider.initiateCall).not.toHaveBeenCalled();
      expect(prisma.call.update).toHaveBeenCalledWith({
        where: { id: 'call-1' },
        data: expect.objectContaining({ status: CallStatus.SKIPPED }),
      });
    });

    it('skips the call when the org has no vapi assistant id', async () => {
      prisma.lead.findFirst.mockResolvedValue({
        id: 'lead-1',
        phone: '+33612345678',
        organization: { twilioNumber: '+3312345678', vapiAssistantId: null, vapiApiKey: 'key-1' },
      });

      await service.startOutboundCall('lead-1', 'org-1');

      expect(provider.initiateCall).not.toHaveBeenCalled();
      expect(prisma.call.update).toHaveBeenCalledWith({
        where: { id: 'call-1' },
        data: expect.objectContaining({ status: CallStatus.SKIPPED }),
      });
    });

    it('signals manual review when the lead has no phone', async () => {
      prisma.lead.findFirst.mockResolvedValue({
        id: 'lead-1',
        phone: null,
        organization: { twilioNumber: null, vapiAssistantId: null },
      });

      await service.startOutboundCall('lead-1', 'org-1');

      expect(prisma.lead.update).toHaveBeenCalledWith({
        where: { id: 'lead-1' },
        data: { status: LeadStatus.HUMAN_REVIEW },
      });
    });
  });

  describe('handleVapiWebhook', () => {
    it('records transcript messages and qualifies the lead on completion', async () => {
      prisma.call.findFirst.mockResolvedValue({ id: 'call-1', leadId: 'lead-1' });

      await service.handleVapiWebhook({
        id: 'vapi-123',
        status: 'completed',
        messages: [
          { role: 'assistant', content: 'Bonjour, votre tarif est 899 EUR.' },
          { role: 'customer', content: "D'accord, envoyez-moi le lien." },
        ],
      });

      expect(prisma.call.update).toHaveBeenCalledWith({
        where: { id: 'call-1' },
        data: expect.objectContaining({ status: CallStatus.COMPLETED }),
      });
      expect(prisma.callMessage.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({ role: 'AGENT', content: 'Bonjour, votre tarif est 899 EUR.' }),
          expect.objectContaining({ role: 'CUSTOMER', content: "D'accord, envoyez-moi le lien." }),
        ]),
      });
      expect(prisma.lead.update).toHaveBeenCalledWith({
        where: { id: 'lead-1' },
        data: { status: LeadStatus.QUALIFIED },
      });
    });
  });
});