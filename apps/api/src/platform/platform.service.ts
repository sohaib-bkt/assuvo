import { ConflictException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { UserRole } from '../generated/prisma/client';
import {
  CreateOrganizationDto,
  UpdateOrganizationActiveDto,
  UpdateOrganizationConfigDto,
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
    const organizations = await this.prisma.organization.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { users: true, leads: true, clients: true, applications: true } },
        users: { select: { id: true, email: true, role: true, isActive: true } },
        pricingRules: { select: { insuranceType: true, priceCents: true, isActive: true } },
      },
    });
    return organizations.map((org) => this.toAdminSummary(org));
  }

  private toAdminSummary(
    org: {
      id: string;
      name: string;
      isActive: boolean;
      twilioNumber: string | null;
      vapiAssistantId: string | null;
      stripeSecretKey: string | null;
      stripeWebhookSecret: string | null;
      resendApiKey: string | null;
      resendFrom: string | null;
      twilioSmsFrom: string | null;
      createdAt: Date;
      updatedAt: Date;
      _count?: { users: number; leads: number; clients: number; applications: number };
      users?: { id: string; email: string; role: string; isActive: boolean }[];
      pricingRules?: { insuranceType: string; priceCents: number; isActive: boolean }[];
    },
  ) {
    return {
      id: org.id,
      name: org.name,
      isActive: org.isActive,
      twilioNumber: org.twilioNumber,
      vapiAssistantId: org.vapiAssistantId,
      resendFrom: org.resendFrom,
      twilioSmsFrom: org.twilioSmsFrom,
      stripeConfigured: Boolean(org.stripeSecretKey?.trim()),
      stripeSecretKeyMasked: org.stripeSecretKey ? this.maskKey(org.stripeSecretKey) : null,
      stripeWebhookSecretConfigured: Boolean(org.stripeWebhookSecret?.trim()),
      resendConfigured: Boolean(org.resendApiKey?.trim()),
      createdAt: org.createdAt,
      updatedAt: org.updatedAt,
      _count: org._count ?? { users: 0, leads: 0, clients: 0, applications: 0 },
      users: org.users ?? [],
      pricingRules: org.pricingRules ?? [],
    };
  }

  private maskKey(key: string): string {
    if (key.length <= 12) {
      return `${key.slice(0, 4)}…`;
    }
    return `${key.slice(0, 8)}…${key.slice(-4)}`;
  }

  async getConfig(id: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        twilioNumber: true,
        vapiAssistantId: true,
        vapiApiKey: true,
        stripeSecretKey: true,
        stripeWebhookSecret: true,
        resendApiKey: true,
        resendFrom: true,
        twilioSmsFrom: true,
      },
    });
    if (!org) {
      throw new ConflictException('ORGANIZATION_NOT_FOUND');
    }
    return {
      id: org.id,
      name: org.name,
      twilioNumber: org.twilioNumber,
      vapiAssistantId: org.vapiAssistantId,
      vapiApiKeyMasked: org.vapiApiKey ? this.maskKey(org.vapiApiKey) : null,
      resendFrom: org.resendFrom,
      twilioSmsFrom: org.twilioSmsFrom,
      stripeConfigured: Boolean(org.stripeSecretKey?.trim()),
      stripeSecretKeyMasked: org.stripeSecretKey ? this.maskKey(org.stripeSecretKey) : null,
      stripeWebhookSecretConfigured: Boolean(org.stripeWebhookSecret?.trim()),
      resendConfigured: Boolean(org.resendApiKey?.trim()),
      resendApiKeyMasked: org.resendApiKey ? this.maskKey(org.resendApiKey) : null,
    };
  }

  async updateConfig(id: string, dto: UpdateOrganizationConfigDto) {
    const data: Record<string, string | null> = {};
    if (dto.twilioNumber !== undefined) data.twilioNumber = dto.twilioNumber.trim() || null;
    if (dto.vapiAssistantId !== undefined) data.vapiAssistantId = dto.vapiAssistantId.trim() || null;
    if (dto.vapiApiKey !== undefined) data.vapiApiKey = dto.vapiApiKey.trim() || null;
    if (dto.stripeSecretKey !== undefined) data.stripeSecretKey = dto.stripeSecretKey.trim() || null;
    if (dto.stripeWebhookSecret !== undefined) data.stripeWebhookSecret = dto.stripeWebhookSecret.trim() || null;
    if (dto.resendApiKey !== undefined) data.resendApiKey = dto.resendApiKey.trim() || null;
    if (dto.resendFrom !== undefined) data.resendFrom = dto.resendFrom.trim() || null;
    if (dto.twilioSmsFrom !== undefined) data.twilioSmsFrom = dto.twilioSmsFrom.trim() || null;

    await this.prisma.organization.update({ where: { id }, data });
    return this.getConfig(id);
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
        vapiApiKey: dto.vapiApiKey ?? null,
        stripeSecretKey: dto.stripeSecretKey ?? null,
        stripeWebhookSecret: dto.stripeWebhookSecret ?? null,
        resendApiKey: dto.resendApiKey ?? null,
        resendFrom: dto.resendFrom ?? null,
        twilioSmsFrom: dto.twilioSmsFrom ?? null,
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
    return { organization: this.summaryFromCreated(organization), apiKey };
  }

  private summaryFromCreated(
    org: {
      id: string;
      name: string;
      twilioNumber: string | null;
      vapiAssistantId: string | null;
      resendFrom: string | null;
      twilioSmsFrom: string | null;
      stripeSecretKey: string | null;
    },
  ) {
    return {
      id: org.id,
      name: org.name,
      twilioNumber: org.twilioNumber,
      vapiAssistantId: org.vapiAssistantId,
      resendFrom: org.resendFrom,
      twilioSmsFrom: org.twilioSmsFrom,
      stripeConfigured: Boolean(org.stripeSecretKey?.trim()),
      stripeSecretKeyMasked: org.stripeSecretKey ? this.maskKey(org.stripeSecretKey) : null,
    };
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