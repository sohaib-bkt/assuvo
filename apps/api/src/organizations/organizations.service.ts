import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateOrganizationStripeDto, UpdateOrganizationVoiceDto } from '../platform/dto/organization.dto';
import { UpdateAssistantConfigDto } from './dto/assistant-config.dto';

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOwn(organizationId: string) {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true,
        name: true,
        isActive: true,
        twilioNumber: true,
        vapiAssistantId: true,
      },
    });
    if (!organization) {
      throw new NotFoundException('ORGANIZATION_NOT_FOUND');
    }
    return organization;
  }

  async getAssistantConfig(organizationId: string) {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true,
        twilioNumber: true,
        vapiAssistantId: true,
      },
    });
    if (!organization) {
      throw new NotFoundException('ORGANIZATION_NOT_FOUND');
    }
    return {
      vapiAssistantId: organization.vapiAssistantId ?? null,
      twilioNumber: organization.twilioNumber ?? null,
    };
  }

  async updateAssistantConfig(
    organizationId: string,
    dto: UpdateAssistantConfigDto,
  ) {
    const data: Record<string, string | null> = {};
    if (dto.twilioNumber !== undefined) {
      data.twilioNumber = dto.twilioNumber.trim() || null;
    }
    if (dto.vapiAssistantId !== undefined) {
      data.vapiAssistantId = dto.vapiAssistantId.trim() || null;
    }
    if (dto.vapiApiKey !== undefined) {
      data.vapiApiKey = dto.vapiApiKey.trim() || null;
    }

    const organization = await this.prisma.organization.update({
      where: { id: organizationId },
      data,
    });

    return {
      id: organization.id,
      twilioNumber: organization.twilioNumber,
      vapiAssistantId: organization.vapiAssistantId,
    };
  }

  async getVoiceStatus(organizationId: string) {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, twilioNumber: true, vapiAssistantId: true, vapiApiKey: true },
    });
    if (!organization) {
      throw new NotFoundException('ORGANIZATION_NOT_FOUND');
    }
    return {
      id: organization.id,
      configured: Boolean(organization.vapiApiKey?.trim() && organization.vapiAssistantId?.trim()),
      vapiAssistantId: organization.vapiAssistantId ?? null,
      twilioNumber: organization.twilioNumber ?? null,
      vapiApiKeyMasked: organization.vapiApiKey ? this.maskKey(organization.vapiApiKey) : null,
    };
  }

  async verifyVoice(organizationId: string) {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { vapiApiKey: true, vapiAssistantId: true },
    });
    if (!organization) {
      throw new NotFoundException('ORGANIZATION_NOT_FOUND');
    }
    const apiKey = organization.vapiApiKey?.trim() || '';
    const assistantId = organization.vapiAssistantId?.trim() || '';
    if (!apiKey || !assistantId) {
      return { ok: false as const, error: 'VOICE_NOT_CONFIGURED' };
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(`https://api.vapi.ai/assistant/${encodeURIComponent(assistantId)}`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: controller.signal,
      });
      if (!response.ok) {
        return { ok: false as const, error: `VAPI_VERIFY_FAILED:${response.status}` };
      }
      const json = (await response.json()) as { name?: string };
      return { ok: true as const, assistantName: json.name ?? null };
    } catch {
      return { ok: false as const, error: 'VAPI_VERIFY_ERROR' };
    } finally {
      clearTimeout(timeout);
    }
  }

  async updateVoice(organizationId: string, dto: UpdateOrganizationVoiceDto) {
    const data: Record<string, string | null> = {};
    if (dto.twilioNumber !== undefined) {
      data.twilioNumber = dto.twilioNumber.trim() || null;
    }
    if (dto.vapiAssistantId !== undefined) {
      data.vapiAssistantId = dto.vapiAssistantId.trim() || null;
    }

    const organization = await this.prisma.organization.update({
      where: { id: organizationId },
      data,
    });

    return {
      id: organization.id,
      twilioNumber: organization.twilioNumber,
      vapiAssistantId: organization.vapiAssistantId,
    };
  }

  async getStripe(organizationId: string) {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true,
        stripeSecretKey: true,
        stripeWebhookSecret: true,
      },
    });
    if (!organization) {
      throw new NotFoundException('ORGANIZATION_NOT_FOUND');
    }
    return {
      id: organization.id,
      stripeConfigured: Boolean(organization.stripeSecretKey),
      stripeSecretKeyMasked: organization.stripeSecretKey
        ? this.maskKey(organization.stripeSecretKey)
        : null,
      stripeWebhookSecretConfigured: Boolean(organization.stripeWebhookSecret),
    };
  }

  async updateStripe(organizationId: string, dto: UpdateOrganizationStripeDto) {
    const data: Record<string, string | null> = {};
    if (dto.stripeSecretKey !== undefined) {
      data.stripeSecretKey = dto.stripeSecretKey.trim() || null;
    }
    if (dto.stripeWebhookSecret !== undefined) {
      data.stripeWebhookSecret = dto.stripeWebhookSecret.trim() || null;
    }

    const organization = await this.prisma.organization.update({
      where: { id: organizationId },
      data,
    });

    return {
      id: organization.id,
      stripeConfigured: Boolean(organization.stripeSecretKey),
      stripeSecretKeyMasked: organization.stripeSecretKey
        ? this.maskKey(organization.stripeSecretKey)
        : null,
      stripeWebhookSecretConfigured: Boolean(organization.stripeWebhookSecret),
    };
  }

  private maskKey(key: string): string {
    if (key.length <= 12) {
      return `${key.slice(0, 4)}…`;
    }
    return `${key.slice(0, 8)}…${key.slice(-4)}`;
  }
}