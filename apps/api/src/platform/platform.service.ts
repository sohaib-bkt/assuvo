import { ConflictException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { UserRole } from '../generated/prisma/client';
import {
  CreateOrganizationDto,
  UpdateOrganizationActiveDto,
  UpdateOrganizationStripeDto,
  UpdateOrganizationVoiceDto,
} from './dto/organization.dto';

@Injectable()
export class PlatformService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly apiKeys: ApiKeysService,
  ) {}

  async listOrganizations() {
    return this.prisma.organization.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { users: true, leads: true, clients: true, applications: true } },
        users: { select: { id: true, email: true, role: true, isActive: true } },
        pricingRules: { select: { insuranceType: true, priceCents: true, isActive: true } },
      },
    });
  }

  async createOrganization(dto: CreateOrganizationDto) {
    const existing = await this.prisma.organization.findFirst({
      where: { name: { equals: dto.name, mode: 'insensitive' } },
    });
    if (existing) {
      throw new ConflictException('ORGANIZATION_NAME_TAKEN');
    }
    if (dto.brokerEmail) {
      const user = await this.prisma.user.findUnique({
        where: { email: dto.brokerEmail.toLowerCase() },
      });
      if (user) {
        throw new ConflictException('BROKER_EMAIL_ALREADY_REGISTERED');
      }
    }

    const organization = await this.prisma.organization.create({
      data: {
        name: dto.name,
        twilioNumber: dto.twilioNumber ?? null,
        vapiAssistantId: dto.vapiAssistantId ?? null,
        stripeSecretKey: dto.stripeSecretKey ?? null,
        stripeWebhookSecret: dto.stripeWebhookSecret ?? null,
      },
    });

    if (dto.brokerEmail && dto.brokerPassword) {
      await this.prisma.user.create({
        data: {
          email: dto.brokerEmail.toLowerCase(),
          passwordHash: await bcrypt.hash(dto.brokerPassword, 10),
          role: UserRole.COURTIER,
          organizationId: organization.id,
        },
      });
    }

    if (dto.autoPriceCents != null) {
      await this.prisma.pricingRule.create({
        data: {
          organizationId: organization.id,
          insuranceType: 'AUTO',
          priceCents: dto.autoPriceCents,
        },
      });
    }

    const { apiKey } = await this.apiKeys.issue(organization.id, 'website-form');
    return { organization, apiKey };
  }

  async setActive(id: string, dto: UpdateOrganizationActiveDto) {
    await this.prisma.organization.update({
      where: { id },
      data: { isActive: dto.isActive },
    });
    return { id, isActive: dto.isActive };
  }

  async updateVoice(id: string, dto: UpdateOrganizationVoiceDto) {
    const organization = await this.prisma.organization.update({
      where: { id },
      data: {
        twilioNumber: dto.twilioNumber ?? undefined,
        vapiAssistantId: dto.vapiAssistantId ?? undefined,
      },
    });
    return {
      id: organization.id,
      twilioNumber: organization.twilioNumber,
      vapiAssistantId: organization.vapiAssistantId,
    };
  }

  async updateStripe(id: string, dto: UpdateOrganizationStripeDto) {
    if (dto.stripeSecretKey == null && dto.stripeWebhookSecret == null) {
      return { id, stripeConfigured: false };
    }
    const organization = await this.prisma.organization.update({
      where: { id },
      data: {
        stripeSecretKey: dto.stripeSecretKey ?? undefined,
        stripeWebhookSecret: dto.stripeWebhookSecret ?? undefined,
      },
    });
    return {
      id: organization.id,
      stripeConfigured: Boolean(organization.stripeSecretKey?.trim()),
    };
  }
}