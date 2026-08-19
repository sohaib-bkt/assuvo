import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/types/authenticated-user';
import { PricingService } from './pricing.service';
import { UpsertPricingRuleDto, UpdatePricingRuleStatusDto } from './dto/pricing-rule.dto';

@ApiTags('pricing')
@Controller('pricing')
@UseGuards(JwtAuthGuard)
export class PricingController {
  constructor(private readonly pricingService: PricingService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.pricingService.listByOrganization(user.organizationId);
  }

  @Get('quote')
  async quote(
    @CurrentUser() user: AuthenticatedUser,
    @Query('insuranceType') insuranceType: string,
  ) {
    return this.pricingService.getQuote(user.organizationId, insuranceType);
  }

  @Post()
  upsert(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpsertPricingRuleDto) {
    return this.pricingService.upsert(user.organizationId, dto);
  }

  @Patch(':insuranceType/status')
  setActive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('insuranceType') insuranceType: string,
    @Body() dto: UpdatePricingRuleStatusDto,
  ) {
    return this.pricingService.setActive(user.organizationId, insuranceType, dto.isActive ?? true);
  }
}