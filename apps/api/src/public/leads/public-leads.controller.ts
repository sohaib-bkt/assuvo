import { Body, Controller, Headers, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ApiKeyGuard, ApiKeyRequestContext } from '../../api-keys/api-key.guard';
import { CurrentApiKey } from './decorators/current-api-key.decorator';
import { PublicLeadsService } from './public-leads.service';
import { IntakeLeadDto } from './dto/intake-lead.dto';
import { LeadSource } from '../../generated/prisma/client';

@ApiTags('public')
@ApiBearerAuth()
@Controller('v1/public/leads')
@UseGuards(ApiKeyGuard)
export class PublicLeadsController {
  constructor(private readonly publicLeadsService: PublicLeadsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentApiKey() apiKeyContext: ApiKeyRequestContext,
    @Body() dto: IntakeLeadDto,
    @Headers('x-lead-source') source?: string,
  ) {
    return this.publicLeadsService.create(
      apiKeyContext.organizationId,
      dto,
      this.parseSource(source),
    );
  }

  private parseSource(source?: string): LeadSource {
    const normalized = source?.toUpperCase();
    if (normalized && normalized in LeadSource) {
      return normalized as LeadSource;
    }
    return LeadSource.WEBSITE;
  }
}