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
import { ApplicationsService } from '../applications/applications.service';

interface VapiToolCallBody {
  organizationId?: string;
  insuranceType?: string;
  leadId?: string;
  message?: {
    type?: string;
    functionCall?: {
      name?: string;
      parameters?: Record<string, unknown>;
    };
    parameters?: Record<string, unknown>;
  };
  call?: {
    id?: string;
    metadata?: Record<string, unknown>;
  };
}

interface ResolvedToolCall {
  name: string | undefined;
  parameters: Record<string, unknown>;
  metadata: Record<string, unknown>;
}

@ApiTags('webhooks')
@Controller('webhooks')
export class WebhooksController {
  constructor(
    private readonly webhooksService: WebhooksService,
    private readonly voiceService: VoiceService,
    private readonly pricingService: PricingService,
    private readonly applicationsService: ApplicationsService,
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

  /**
   * Tool called by the voice agent to fetch the broker's live price.
   * Vapi posts a nested function-call payload; we also accept the flat
   * test format `{ organizationId, insuranceType }`.
   */
  @Post('vapi/tools/quote')
  @UseGuards(VapiWebhookGuard)
  async quote(
    @Headers('x-vapi-signature') _signature: string | undefined,
    @Body() body: VapiToolCallBody,
  ) {
    const tool = this.resolveToolCall(body);
    const organizationId = String(tool.metadata.organizationId ?? body.organizationId ?? '');
    const insuranceType = String(tool.parameters.insuranceType ?? body.insuranceType ?? '');

    if (!organizationId || !insuranceType) {
      return { result: "Je n'ai pas pu récupérer le tarif : informations de devis manquantes." };
    }

    try {
      const quote = await this.pricingService.getQuote(organizationId, insuranceType);
      if (!quote) {
        return { result: `Aucun tarif actif n'est configuré pour l'assurance ${insuranceType}.` };
      }
      return {
        result: `Le tarif pour une assurance ${insuranceType} est de ${quote.formatted}.`,
        quote: `${quote.formatted} per year`,
        priceCents: quote.priceCents,
        currency: quote.currency,
      };
    } catch {
      return { result: "Une erreur est survenue lors de la consultation du tarif. Proposez un rappel par un conseiller." };
    }
  }

  /**
   * Tool called by the voice agent when the prospect is interested:
   * mints the secure client link and sends it by SMS + email.
   */
  @Post('vapi/tools/send-link')
  @UseGuards(VapiWebhookGuard)
  async sendLink(
    @Headers('x-vapi-signature') _signature: string | undefined,
    @Body() body: VapiToolCallBody,
  ) {
    const tool = this.resolveToolCall(body);
    const leadId = String(tool.metadata.leadId ?? body.leadId ?? '');
    const organizationId = String(tool.metadata.organizationId ?? body.organizationId ?? '');

    if (!leadId || !organizationId) {
      return { result: "Je ne peux pas envoyer le lien : le dossier n'est pas identifié." };
    }

    try {
      const issued = await this.applicationsService.issueSecureLink(leadId, organizationId);
      const channels = [issued.delivery.sms, issued.delivery.email];
      if (channels.every((c) => c === 'failed')) {
        return {
          result: "L'envoi du lien sécurisé a échoué pour le moment.",
          link: issued.link,
          expiresAt: issued.expiresAt.toISOString(),
        };
      }
      return {
        result:
          'Le lien sécurisé a bien été envoyé au prospect par SMS et email. ' +
          'Il pourra y compléter son dossier et déposer ses documents sans créer de compte.',
        link: issued.link,
        expiresAt: issued.expiresAt.toISOString(),
        delivery: issued.delivery,
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        return { result: "Je ne retrouve pas le dossier correspondant à ce prospect." };
      }
      return { result: "Une erreur est survenue lors de l'envoi du lien sécurisé." };
    }
  }

  private resolveToolCall(body: VapiToolCallBody): ResolvedToolCall {
    const functionCall = body.message?.functionCall;
    const parameters =
      functionCall?.parameters ?? body.message?.parameters ?? {};
    const metadata = body.call?.metadata ?? {};

    return {
      name: functionCall?.name,
      parameters,
      metadata,
    };
  }
}
