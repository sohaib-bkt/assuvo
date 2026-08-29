import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CreatePaymentLinkInput,
  CreatedPaymentLink,
  PaymentsNotConfiguredError,
  PaymentProvider,
  PAYMENT_PROVIDER,
} from './payments.provider';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  isConfigured(): boolean {
    return Boolean(this.config.get<string>('STRIPE_SECRET_KEY'));
  }

  /**
   * Stripe identity resolution per organization:
   * 1. the organization's own stripeSecretKey (per-org Stripe account)
   * 2. otherwise the platform-wide STRIPE_SECRET_KEY env value.
   */
  async resolveSecretKey(organizationId?: string): Promise<string> {
    if (organizationId) {
      const org = await this.prisma.organization.findUnique({
        where: { id: organizationId },
        select: { stripeSecretKey: true },
      });
      const orgKey = org?.stripeSecretKey?.trim();
      if (orgKey) {
        return orgKey;
      }
    }
    return this.config.get<string>('STRIPE_SECRET_KEY')?.trim() ?? '';
  }

  async createPaymentLink(input: CreatePaymentLinkInput): Promise<CreatedPaymentLink> {
    const secretKey = await this.resolveSecretKey(input.organizationId);
    if (!secretKey) {
      throw new PaymentsNotConfiguredError();
    }

    const link = await this.provider.createPaymentLink(input, secretKey);
    this.logger.log(`[payments] payment link created ref=${link.ref} org=${input.organizationId}`);
    return link;
  }
}