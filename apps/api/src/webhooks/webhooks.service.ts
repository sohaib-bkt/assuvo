import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import { LEAD_CREATED_QUEUE } from '../public/leads/public-leads.service';
import { WebhookLeadDto } from './dto/webhook-lead.dto';
import { LeadSource } from '../generated/prisma/client';

export interface WebhookLeadResult {
  success: true;
  leadId: string;
  status: 'NEW';
}

@Injectable()
export class WebhooksService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(LEAD_CREATED_QUEUE) private readonly leadQueue: Queue,
  ) {}

  async createLead(organizationId: string, dto: WebhookLeadDto): Promise<WebhookLeadResult> {
    const source = dto.source ?? LeadSource.WEBSITE;

    const lead = await this.prisma.lead.create({
      data: {
        organizationId,
        source,
        insuranceType: dto.insuranceType,
        firstName: dto.firstName,
        lastName: dto.lastName,
        email: dto.email?.toLowerCase(),
        phone: dto.phone,
        metadata: dto.metadata ? JSON.parse(JSON.stringify(dto.metadata)) : undefined,
      },
    });

    await this.leadQueue
      .add('process', { leadId: lead.id, organizationId })
      .catch((error) => {
        // Lead is saved; failing to enqueue must not break the webhook response.
        console.error('Failed to enqueue lead-created job', error);
      });

    return { success: true, leadId: lead.id, status: 'NEW' };
  }
}