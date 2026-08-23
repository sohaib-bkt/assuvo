import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { OutboundWebhookService } from '../webhooks/outbound-webhook.service';
import { CreateLeadDto } from './dto/create-lead.dto';
import { UpdateLeadStatusDto } from './dto/update-lead-status.dto';
import { LeadStatus } from '../generated/prisma/client';

@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outboundWebhooks: OutboundWebhookService,
  ) {}

  async create(organizationId: string, dto: CreateLeadDto) {
    const lead = await this.prisma.lead.create({
      data: {
        ...dto,
        source: dto.source,
        organizationId,
      },
    });
    await this.outboundWebhooks.emit(organizationId, 'lead.created', {
      leadId: lead.id,
      status: lead.status,
      insuranceType: lead.insuranceType,
      source: lead.source,
      email: lead.email,
      phone: lead.phone,
    });
    return lead;
  }

  async findAll(organizationId: string, status?: LeadStatus) {
    return this.prisma.lead.findMany({
      where: { organizationId, ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateStatus(organizationId: string, id: string, dto: UpdateLeadStatusDto) {
    const lead = await this.prisma.lead.findFirst({ where: { id, organizationId } });
    if (!lead) {
      throw new ForbiddenException('LEAD_NOT_FOUND');
    }
    return this.prisma.lead.update({ where: { id }, data: { status: dto.status } });
  }

  async findOne(organizationId: string, id: string) {
    const lead = await this.prisma.lead.findFirst({ where: { id, organizationId } });
    if (!lead) {
      throw new ForbiddenException('LEAD_NOT_FOUND');
    }
    return lead;
  }
}