import { Body, Controller, Headers, NotFoundException, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { CurrentApiKey } from '../public/leads/decorators/current-api-key.decorator';
import type { ApiKeyRequestContext } from '../api-keys/api-key.guard';
import { VapiWebhookGuard } from './vapi-webhook.guard';
import { WebhooksService } from './webhooks.service';
import { WebhookLeadDto } from './dto/webhook-lead.dto';
import { VoiceService } from '../voice/voice.service';
import { PricingService } from '../pricing/pricing.service';

@ApiTags('webhooks')
@Controller('webhooks')
export class WebhooksController {
  constructor(
    private readonly webhooksService: WebhooksService,
    private readonly voiceService: VoiceService,
    private readonly pricingService: PricingService,
  ) {}

  @Post('leads')
  @UseGuards(ApiKeyGuard)
  createLead(@CurrentApiKey() ctx: ApiKeyRequestContext, @Body() dto: WebhookLeadDto) {
    return this.webhooksService.createLead(ctx.organizationId, dto);
  }

  @Post('vapi')
  @UseGuards(VapiWebhookGuard)
  vapiEvent(@Headers('x-vapi-signature') _signature: string | undefined, @Body() body: Record<string, unknown>) {
    return this.voiceService.handleVapiWebhook(body);
  }

  @Post('vapi/tools/quote')
  @UseGuards(VapiWebhookGuard)
  async quote(
    @Headers('x-vapi-signature') _signature: string | undefined,
    @Body() body: { organizationId?: string; insuranceType?: string },
  ) {
    const { organizationId, insuranceType } = body;
    if (!organizationId || !insuranceType) {
      return { error: 'organizationId and insuranceType are required' };
    }
    const quote = await this.pricingService.getQuote(organizationId, insuranceType);
    if (!quote) {
      throw new NotFoundException('NO_ACTIVE_QUOTE_FOR_INSURANCE_TYPE');
    }
    return {
      quote: `${quote.formatted} per year`,
      priceCents: quote.priceCents,
      currency: quote.currency,
    };
  }
}