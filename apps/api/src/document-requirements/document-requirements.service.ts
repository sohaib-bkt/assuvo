import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateDocumentRequirementDto,
  UpdateDocumentRequirementDto,
} from './dto/document-requirement.dto';

@Injectable()
export class DocumentRequirementsService {
  constructor(private readonly prisma: PrismaService) {}

  list(organizationId: string, insuranceType?: string) {
    return this.prisma.documentRequirement.findMany({
      where: {
        organizationId,
        ...(insuranceType ? { insuranceType } : {}),
      },
      orderBy: [{ insuranceType: 'asc' }, { name: 'asc' }],
    });
  }

  create(organizationId: string, dto: CreateDocumentRequirementDto) {
    return this.prisma.documentRequirement.upsert({
      where: {
        organizationId_insuranceType_name: {
          organizationId,
          insuranceType: dto.insuranceType,
          name: dto.name,
        },
      },
      create: {
        organizationId,
        insuranceType: dto.insuranceType,
        name: dto.name,
        description: dto.description,
      },
      update: {
        description: dto.description,
        isActive: true,
      },
    });
  }

  async update(
    organizationId: string,
    id: string,
    dto: UpdateDocumentRequirementDto,
  ) {
    await this.assertOwned(organizationId, id);
    return this.prisma.documentRequirement.update({
      where: { id },
      data: dto,
    });
  }

  async remove(organizationId: string, id: string): Promise<void> {
    await this.assertOwned(organizationId, id);
    await this.prisma.documentRequirement.delete({ where: { id } });
  }

  private async assertOwned(organizationId: string, id: string): Promise<void> {
    const requirement = await this.prisma.documentRequirement.findFirst({
      where: { id, organizationId },
      select: { id: true },
    });
    if (!requirement) {
      throw new NotFoundException('DOCUMENT_REQUIREMENT_NOT_FOUND');
    }
  }
}
