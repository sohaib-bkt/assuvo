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