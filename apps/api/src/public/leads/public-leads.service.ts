import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { IntakeLeadDto } from './dto/intake-lead.dto';
import { LeadSource } from '../../generated/prisma/client';

export const LEAD_CREATED_QUEUE = 'lead-created';

export interface PublicLeadResponse {
  success: true;
  leadId: string;
  status: 'NEW';
}

@Injectable()
export class PublicLeadsService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(LEAD_CREATED_QUEUE) private readonly leadQueue: Queue,
  ) {}

  async create(
    organizationId: string,
    dto: IntakeLeadDto,
    source: LeadSource = LeadSource.WEBSITE,
  ): Promise<PublicLeadResponse> {
    const lead = await this.prisma.lead.create({
      data: {
        organizationId,
        source,
        insuranceType: dto.insuranceType,
        externalId: dto.externalId,
        firstName: dto.contact.firstName,
        lastName: dto.contact.lastName,
        email: dto.contact.email.toLowerCase(),
        phone: dto.contact.phone,
        metadata: JSON.parse(
          JSON.stringify({
            vehicle: dto.vehicle,
            request: dto.request,
            profile: dto.profile,
            history: { ...dto.history, claims: dto.history.claims },
            bonusMalus: dto.bonusMalus,
            currentInsurance: dto.currentInsurance,
            termsAccepted: dto.contact.termsAccepted,
          }),
        ),
      },
    });

    // The webhook must be fast: queue the follow-up (Sprint 2 triggers the AI call).
    await this.leadQueue
      .add('process', { leadId: lead.id, organizationId })
      .catch((error) => {
        // Lead is saved; failing to enqueue must not break the intake response.
        // TODO: alert/monitor in a later sprint.
        console.error('Failed to enqueue lead-created job', error);
      });

    return { success: true, leadId: lead.id, status: 'NEW' };
  }
}