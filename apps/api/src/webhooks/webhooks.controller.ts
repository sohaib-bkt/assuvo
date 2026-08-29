import { Body, Controller, Headers, HttpCode, Logger, NotFoundException, Post, UseGuards } from '@nestjs/common';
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
import { KnowledgeQueryService } from '../knowledge/knowledge-query.service';
import { PrismaService } from '../prisma/prisma.service';

interface VapiToolCallBody {
  organizationId?: string;
  insuranceType?: string;
  leadId?: string;
  question?: string;
  topK?: number;
  message?: {
    type?: string;
    functionCall?: {
      id?: string;
      name?: string;
      parameters?: Record<string, unknown>;
      arguments?: string | Record<string, unknown>;
    };
    toolCalls?: Array<{
      id?: string;
      type?: string;
      function?: {
        name?: string;
        arguments?: string | Record<string, unknown>;
      };
    }>;
    parameters?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
    call?: {
      id?: string;
      orgId?: string;
      metadata?: Record<string, unknown>;
    };
    assistant?: {
      id?: string;
      name?: string;
    };
    phoneNumber?: {
      id?: string;
      orgId?: string;
    };
  };
  call?: {
    id?: string;
    metadata?: Record<string, unknown>;
  };
  metadata?: Record<string, unknown>;
}

interface ResolvedToolCall {
  name: string | undefined;
  toolCallId: string | undefined;
  assistantId: string | undefined;
  parameters: Record<string, unknown>;
  metadata: Record<string, unknown>;
}

@ApiTags('webhooks')
@Controller('webhooks')
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(
    private readonly webhooksService: WebhooksService,
    private readonly voiceService: VoiceService,
    private readonly pricingService: PricingService,
    private readonly applicationsService: ApplicationsService,
    private readonly knowledgeQueryService: KnowledgeQueryService,
    private readonly prisma: PrismaService,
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
  @HttpCode(200)
  @UseGuards(VapiWebhookGuard)
  async quote(
    @Headers('x-vapi-signature') _signature: string | undefined,
    @Body() body: VapiToolCallBody,
  ) {
    this.logger.log(`[vapi-tool] quote raw=${JSON.stringify(body).slice(0, 600)}`);
    const tool = this.resolveToolCall(body);
    const organizationId = await this.resolveOrganizationId(tool, body);
    const insuranceType = String(tool.parameters.insuranceType ?? body.insuranceType ?? '');

    if (!organizationId || !insuranceType) {
      return this.vapiResult(tool, "Je n'ai pas pu récupérer le tarif : informations de devis manquantes.");
    }

    try {
      const quote = await this.pricingService.getQuote(organizationId, insuranceType);
      if (!quote) {
        return this.vapiResult(tool, `Aucun tarif actif n'est configuré pour l'assurance ${insuranceType}.`);
      }
      return this.vapiResult(tool, `Le tarif pour une assurance ${insuranceType} est de ${quote.formatted}.`);
    } catch {
      return this.vapiResult(tool, "Une erreur est survenue lors de la consultation du tarif. Proposez un rappel par un conseiller.");
    }
  }

  /**
   * Tool called by the voice agent when the prospect is interested:
   * mints the secure client link and sends it by SMS + email.
   */
  @Post('vapi/tools/send-link')
  @HttpCode(200)
  @UseGuards(VapiWebhookGuard)
  async sendLink(
    @Headers('x-vapi-signature') _signature: string | undefined,
    @Body() body: VapiToolCallBody,
  ) {
    this.logger.log(`[vapi-tool] send-link raw=${JSON.stringify(body).slice(0, 600)}`);
    const tool = this.resolveToolCall(body);
    const leadId = String(tool.metadata.leadId ?? body.leadId ?? '');
    const organizationId = await this.resolveOrganizationId(tool, body);

    if (!leadId || !organizationId) {
      return this.vapiResult(tool, "Je ne peux pas envoyer le lien : le dossier n'est pas identifié.");
    }

    try {
      const issued = await this.applicationsService.issueSecureLink(leadId, organizationId);
      const channels = [issued.delivery.sms, issued.delivery.email];
      if (channels.every((c) => c === 'failed')) {
        return this.vapiResult(
          tool,
          "L'envoi du lien sécurisé a échoué pour le moment.",
          `link=${issued.link} expiresAt=${issued.expiresAt.toISOString()}`,
        );
      }
      return this.vapiResult(
        tool,
        'Le lien sécurisé a bien été envoyé au prospect par SMS et email. ' +
          'Il pourra y compléter son dossier et déposer ses documents sans créer de compte.',
        `link=${issued.link} delivery=${Object.entries(issued.delivery)
          .map(([k, v]) => `${k}:${v}`)
          .join(',')}`,
      );
    } catch (error) {
      if (error instanceof NotFoundException) {
        return this.vapiResult(tool, "Je ne retrouve pas le dossier correspondant à ce prospect.");
      }
      return this.vapiResult(tool, "Une erreur est survenue lors de l'envoi du lien sécurisé.");
    }
  }

  /**
   * Tool called by the voice agent to search the broker's knowledge base
   * (tarifs, exclusions, coverage, procedures). Returns the top relevant
   * chunks so the agent can answer with accurate, up-to-date data.
   */
  @Post('vapi/tools/search')
  @HttpCode(200)
  @UseGuards(VapiWebhookGuard)
  async searchKnowledge(
    @Headers('x-vapi-signature') _signature: string | undefined,
    @Body() body: VapiToolCallBody,
  ) {
    this.logger.log(`[vapi-tool] search raw=${JSON.stringify(body).slice(0, 600)}`);
    const tool = this.resolveToolCall(body);
    const organizationId = await this.resolveOrganizationId(tool, body);
    const question = String(tool.parameters.question ?? body.question ?? '');
    const topKRaw = tool.parameters.topK ?? body.topK ?? 3;
    const topK = Number.isFinite(Number(topKRaw)) ? Math.min(Math.max(Number(topKRaw), 1), 10) : 3;

    if (!organizationId || !question.trim()) {
      return this.vapiResult(
        tool,
        "Je n'ai pas trouvé d'information dans la base de connaissances pour cette question. " +
          'Proposez de reposer la question différemment.',
      );
    }

    try {
      const results = await this.knowledgeQueryService.query(organizationId, question.trim(), topK);
      if (results.length === 0) {
        return this.vapiResult(
          tool,
          "Je n'ai pas trouvé d'information correspondante dans la base de connaissances. " +
            'Proposez un rappel par un conseiller pour une réponse précise.',
        );
      }

      const answer = results
        .map((r, i) => `${i + 1}. ${r.content}`)
        .join(' | ');
      return this.vapiResult(tool, answer);
    } catch {
      return this.vapiResult(
        tool,
        "Une erreur est survenue lors de la consultation de la base de connaissances. " +
          'Proposez un rappel par un conseiller.',
      );
    }
  }

  /**
   * Wraps a tool result in Vapi's expected response envelope:
   * { results: [{ toolCallId, result }] }, single-line strings only,
   * always served with HTTP 200. `extra` is appended as a "details"
   * (non-envelope) field and ignored by Vapi.
   */
  private vapiResult(
    tool: ResolvedToolCall,
    result: string,
    extra?: string,
  ): { results: Array<{ toolCallId: string | undefined; result: string }> } & Record<string, unknown> {
    const singleLine = result.replace(/[\r\n]+/g, ' ').trim();
    return {
      results: [{ toolCallId: tool.toolCallId, result: singleLine }],
      ...(extra ? { details: extra } : {}),
    };
  }

  private resolveToolCall(body: VapiToolCallBody): ResolvedToolCall {
    const functionCall = body.message?.functionCall;
    const toolCalls = (body.message as { toolCalls?: Array<Record<string, unknown>> } | undefined)?.toolCalls;
    const toolFunction = (toolCalls?.[0] as { function?: { name?: string; arguments?: string | Record<string, unknown> } } | undefined)?.function;
    const rawParameters =
      toolFunction?.arguments ??
      (functionCall?.parameters ?? body.message?.parameters ?? {});
    const parameters =
      typeof rawParameters === 'string'
        ? this.parseToolArguments(rawParameters)
        : rawParameters;
    const metadata = {
    ...((body.message as { metadata?: Record<string, unknown> } | undefined)?.metadata ?? {}),
    ...((body.message as { call?: { metadata?: Record<string, unknown> } } | undefined)?.call?.metadata ?? {}),
    ...(body.call?.metadata ?? {}),
    ...((body as { metadata?: Record<string, unknown> }).metadata ?? {}),
  };

    return {
      name: toolFunction?.name ?? functionCall?.name,
      toolCallId:
        (toolCalls?.[0] as { id?: string } | undefined)?.id ?? functionCall?.id,
      assistantId:
        (body.message as { assistant?: { id?: string } } | undefined)?.assistant?.id,
      parameters,
      metadata,
    };
  }

  private parseToolArguments(raw: string): Record<string, unknown> {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return {};
    }
  }

  /**
   * Multi-tenant org resolution: prefer the org owning the Vapi assistant that
   * actually handled the call (vapiAssistantId), so each ai.marquee-style
   * assistant maps to its own organization. Falls back to the payload metadata
   * for shared/default assistants or scripted test calls.
   */
  private async resolveOrganizationId(
    tool: ResolvedToolCall,
    body: VapiToolCallBody,
  ): Promise<string> {
    const assistantId = tool.assistantId ?? (body.message as { assistant?: { id?: string } } | undefined)?.assistant?.id;
    if (assistantId) {
      try {
        const org = await this.prisma.organization.findFirst({
          where: { vapiAssistantId: assistantId },
          select: { id: true },
        });
        if (org) {
          return org.id;
        }
      } catch {
        // Fall through to metadata-based resolution.
      }
    }
    return String(
      tool.metadata.organizationId ?? body.metadata?.organizationId ?? '',
    );
  }
}
