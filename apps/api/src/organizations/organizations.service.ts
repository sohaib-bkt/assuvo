import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateOrganizationVoiceDto } from '../platform/dto/organization.dto';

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
}