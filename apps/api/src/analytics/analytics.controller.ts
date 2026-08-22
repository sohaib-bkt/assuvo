import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/types/authenticated-user';
import { AnalyticsService, RoiAnalytics } from './analytics.service';

@ApiTags('analytics')
@Controller('analytics')
@UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('roi')
  roi(
    @CurrentUser() user: AuthenticatedUser,
    @Query('days') days?: string,
  ): Promise<RoiAnalytics> {
    const parsed = days ? Number.parseInt(days, 10) : undefined;
    const window = parsed && Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
    return this.analyticsService.getRoi(user.organizationId, window);
  }
}
