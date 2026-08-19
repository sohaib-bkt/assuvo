import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpsertPricingRuleDto } from './dto/pricing-rule.dto';

export interface QuoteResult {
  insuranceType: string;
  priceCents: number;
  currency: string;
  formatted: string;
}

@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService) {}

  async getQuote(organizationId: string, insuranceType: string): Promise<QuoteResult | null> {
    const rule = await this.prisma.pricingRule.findUnique({
      where: {
        organizationId_insuranceType: { organizationId, insuranceType: insuranceType.trim().toUpperCase() },
      },
    });
    if (!rule || !rule.isActive) {
      return null;
    }
    return this.toQuote(rule);
  }

  async listByOrganization(organizationId: string) {
    return this.prisma.pricingRule.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async upsert(organizationId: string, dto: UpsertPricingRuleDto) {
    return this.prisma.pricingRule.upsert({
      where: {
        organizationId_insuranceType: {
          organizationId,
          insuranceType: dto.insuranceType.trim().toUpperCase(),
        },
      },
      create: { ...dto, organizationId, insuranceType: dto.insuranceType.trim().toUpperCase() },
      update: { priceCents: dto.priceCents, isActive: true },
    });
  }

  async setActive(organizationId: string, insuranceType: string, isActive: boolean) {
    const result = await this.prisma.pricingRule.updateMany({
      where: { organizationId, insuranceType: insuranceType.trim().toUpperCase() },
      data: { isActive },
    });
    if (result.count === 0) {
      throw new NotFoundException('PRICING_RULE_NOT_FOUND');
    }
  }

  private toQuote(rule: {
    insuranceType: string;
    priceCents: number;
    currency: string;
  }): QuoteResult {
    const euros = (rule.priceCents / 100).toFixed(2);
    return {
      insuranceType: rule.insuranceType,
      priceCents: rule.priceCents,
      currency: rule.currency,
      formatted: `${euros} ${rule.currency}`,
    };
  }
}