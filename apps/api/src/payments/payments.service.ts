import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CreatePaymentLinkInput,
  CreatedPaymentLink,
  PaymentsNotConfiguredError,
  PaymentProvider,
  PAYMENT_PROVIDER,
} from './payments.provider';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly config: ConfigService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  isConfigured(): boolean {
    return Boolean(this.config.get<string>('STRIPE_SECRET_KEY'));
  }

  async createPaymentLink(input: CreatePaymentLinkInput): Promise<CreatedPaymentLink> {
    if (!this.isConfigured()) {
      throw new PaymentsNotConfiguredError();
    }
    const link = await this.provider.createPaymentLink(input);
    this.logger.log(`[payments] payment link created ref=${link.ref}`);
    return link;
  }
}
