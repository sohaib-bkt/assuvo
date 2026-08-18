import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { LEAD_CREATED_QUEUE } from '../public/leads/public-leads.service';

interface LeadCreatedJob {
  leadId: string;
  organizationId: string;
}

@Injectable()
@Processor(LEAD_CREATED_QUEUE)
export class LeadsProcessor extends WorkerHost {
  private readonly logger = new Logger(LeadsProcessor.name);

  async process(job: Job<LeadCreatedJob>): Promise<void> {
    const { leadId, organizationId } = job.data;

    // Sprint 2: a voice call will be triggered here (Vapi outbound).
    this.logger.log(`[lead-created] lead=${leadId} org=${organizationId}`);
  }
}