import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { LEAD_CREATED_QUEUE } from '../public/leads/public-leads.service';
import { VoiceService } from '../voice/voice.service';

interface LeadCreatedJob {
  leadId: string;
  organizationId: string;
}

@Injectable()
@Processor(LEAD_CREATED_QUEUE)
export class LeadsProcessor extends WorkerHost {
  private readonly logger = new Logger(LeadsProcessor.name);

  constructor(private readonly voiceService: VoiceService) {
    super();
  }

  async process(job: Job<LeadCreatedJob>): Promise<void> {
    const { leadId, organizationId } = job.data;

    // Sprint 2: outbound AI voice call (Vapi) to qualify the lead.
    await this.voiceService.startOutboundCall(leadId, organizationId);

    this.logger.log(`[lead-created] lead=${leadId} org=${organizationId} processed`);
  }
}