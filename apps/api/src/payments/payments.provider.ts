import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface CreatePaymentLinkInput {
  amountCents: number;
  currency: string;
  description: string;
  metadata: Record<string, string>;
}

export interface CreatedPaymentLink {
  url: string;
  ref: string;
}

export class PaymentsNotConfiguredError extends Error {
  constructor() {
    super('STRIPE_NOT_CONFIGURED');
    this.name = 'PaymentsNotConfiguredError';
  }
}

export interface PaymentProvider {
  createPaymentLink(input: CreatePaymentLinkInput): Promise<CreatedPaymentLink>;
}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

/**
 * Stripe Payment Links via plain REST (no SDK dependency).
 * Creates a hosted payment page; completion is confirmed by the
 * `checkout.session.completed` webhook handled in WebhooksModule.
 */
@Injectable()
export class StripePaymentProvider implements PaymentProvider {
  private readonly logger = new Logger(StripePaymentProvider.name);

  constructor(private readonly config: ConfigService) {}

  async createPaymentLink(input: CreatePaymentLinkInput): Promise<CreatedPaymentLink> {
    const secretKey = this.config.get<string>('STRIPE_SECRET_KEY');
    if (!secretKey) {
      throw new PaymentsNotConfiguredError();
    }

    const params = new URLSearchParams();
    params.set('line_items[0][quantity]', '1');
    params.set('line_items[0][price_data][currency]', input.currency.toLowerCase());
    params.set('line_items[0][price_data][unit_amount]', String(input.amountCents));
    params.set('line_items[0][price_data][product_data][name]', input.description);
    for (const [key, value] of Object.entries(input.metadata)) {
      params.set(`metadata[${key}]`, value);
    }

    const response = await fetch('https://api.stripe.com/v1/payment_links', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params,
    });

    if (!response.ok) {
      const detail = await response.text();
      this.logger.error(`[payments] Stripe error (${response.status}): ${detail.slice(0, 400)}`);
      throw new Error(`STRIPE_PAYMENT_LINK_FAILED`);
    }

    const data = (await response.json()) as { id?: string; url?: string };
    if (!data.id || !data.url) {
      throw new Error('STRIPE_PAYMENT_LINK_INVALID_RESPONSE');
    }
    return { url: data.url, ref: data.id };
  }
}
