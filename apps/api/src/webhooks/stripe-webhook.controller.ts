import { Controller, Headers, HttpCode, Logger, Post, RawBodyRequest, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { createHmac, timingSafeEqual } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OutboundWebhookService } from './outbound-webhook.service';
import { ApplicationStatus } from '../generated/prisma/client';

interface StripeEvent {
  id?: string;
  type?: string;
  data?: {
    object?: {
      id?: string;
      amount_total?: number;
      metadata?: Record<string, string>;
    };
  };
}

@ApiTags('webhooks')
@Controller('webhooks')
export class StripeWebhookController {
  private readonly logger = new Logger(StripeWebhookController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly outboundWebhooks: OutboundWebhookService,
  ) {}

  @Post('stripe')
  @HttpCode(200)
  async handleStripeEvent(
    @Req() request: RawBodyRequest<Request>,
    @Headers('stripe-signature') signatureHeader: string | undefined,
  ): Promise<{ received: boolean }> {
    // Per-organization Stripe accounts: each org may have its own webhook
    // secret. The signature is verified against the caller's secret — the
    // platform-wide env secret plus every org-specific one — because the
    // org is only known after parsing the (signed) payload.
    const candidates = [
      this.config.get<string>('STRIPE_WEBHOOK_SECRET'),
      ...(
        await this.prisma.organization.findMany({
          where: { stripeWebhookSecret: { not: null } },
          select: { stripeWebhookSecret: true },
        })
      )
        .map((org) => org.stripeWebhookSecret)
        .filter((secret): secret is string => Boolean(secret?.trim())),
    ]
      .map((secret) => secret?.trim())
      .filter((secret): secret is string => Boolean(secret));

    if (candidates.length === 0) {
      // Without any secret we accept events so the flow can be tested, but
      // log loudly. Configure a platform or per-org secret before production.
      this.logger.warn('[stripe-webhook] no webhook secret configured — accepting unverified event');
    } else if (
      !candidates.some((secret) => this.verifySignature(signatureHeader, request.rawBody, secret))
    ) {
      this.logger.warn('[stripe-webhook] invalid Stripe signature, rejecting');
      return { received: false };
    }

    let event: StripeEvent;
    try {
      event = JSON.parse((request.rawBody ?? Buffer.from('{}')).toString('utf8')) as StripeEvent;
    } catch {
      return { received: false };
    }

    if (event.type === 'checkout.session.completed') {
      await this.handleCheckoutCompleted(event);
    }

    return { received: true };
  }

  private async handleCheckoutCompleted(event: StripeEvent): Promise<void> {
    const session = event.data?.object;
    const applicationId = session?.metadata?.applicationId;
    if (!applicationId) {
      this.logger.warn('[stripe-webhook] checkout completed without applicationId metadata');
      return;
    }

    const application = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: { lead: { select: { insuranceType: true } } },
    });
    if (!application) {
      this.logger.warn(`[stripe-webhook] unknown application ${applicationId}`);
      return;
    }
    if (application.status === ApplicationStatus.PAID || application.paidAt) {
      this.logger.log(`[stripe-webhook] application ${applicationId} already paid, ignoring duplicate event`);
      return;
    }

    // Verify the billed amount matches the active pricing rule so a malformed
    // or tampered checkout cannot mark a dossier as paid at the wrong price.
    if (session?.amount_total != null) {
      const insuranceType = application.lead?.insuranceType ?? 'AUTO';
      const pricingRule = await this.prisma.pricingRule.findUnique({
        where: {
          organizationId_insuranceType: {
            organizationId: application.organizationId,
            insuranceType,
          },
        },
      });
      if (pricingRule?.isActive && session.amount_total !== pricingRule.priceCents) {
        this.logger.warn(
          `[stripe-webhook] amount mismatch app=${applicationId} expected=${pricingRule.priceCents}c got=${session.amount_total}c`,
        );
        await this.audit.log({
          organizationId: application.organizationId,
          applicationId: application.id,
          action: 'APPLICATION_PAYMENT_REJECTED',
          entityType: 'Application',
          entityId: application.id,
          metadata: {
            stripeEventId: event.id,
            sessionId: session?.id,
            expectedAmountCents: pricingRule.priceCents,
            amountTotalCents: session.amount_total,
            reason: 'AMOUNT_MISMATCH',
          },
        });
        return;
      }
    }

    await this.prisma.application.update({
      where: { id: application.id },
      data: {
        status: ApplicationStatus.PAID,
        paidAt: new Date(),
        // Keep the payment-link ref issued by createPaymentLink instead of
        // overwriting it with the Stripe session id.
        paymentRef: application.paymentRef ?? session?.id ?? null,
      },
    });

    await this.audit.log({
      organizationId: application.organizationId,
      applicationId: application.id,
      action: 'APPLICATION_PAID',
      entityType: 'Application',
      entityId: application.id,
      metadata: {
        stripeEventId: event.id,
        sessionId: session?.id,
        amountTotalCents: session?.amount_total,
      },
    });

    this.logger.log(`[stripe-webhook] application ${applicationId} marked PAID`);

    await this.outboundWebhooks
      .emit(application.organizationId, 'application.paid', {
        applicationId: application.id,
        leadId: application.leadId,
        stripeSessionId: session?.id ?? null,
        amountTotalCents: session?.amount_total ?? null,
      })
      .catch(() => undefined);
  }

  /**
   * Manual implementation of Stripe's v1 signature scheme:
   * header `t=<timestamp>,v1=<hmac_sha256(timestamp.payload)>`.
   * Rejects events older than 5 minutes (replay protection).
   */
  private verifySignature(
    header: string | undefined,
    rawBody: Buffer | undefined,
    secret: string,
  ): boolean {
    if (!header || !rawBody) {
      return false;
    }
    const parts = header.split(',').reduce<Record<string, string>>((acc, part) => {
      const [key, value] = part.split('=');
      if (key && value) {
        acc[key.trim()] = value.trim();
      }
      return acc;
    }, {});

    const timestamp = parts['t'];
    const provided = parts['v1'];
    if (!timestamp || !provided) {
      return false;
    }

    const ageSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));
    if (!Number.isFinite(ageSeconds) || ageSeconds > 300) {
      return false;
    }

    const expected = createHmac('sha256', secret)
      .update(`${timestamp}.${rawBody.toString('utf8')}`)
      .digest('hex');

    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(provided, 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
