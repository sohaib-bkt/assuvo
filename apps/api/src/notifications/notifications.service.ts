import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

export type DeliveryStatus = 'sent' | 'skipped' | 'failed';

export interface SecureLinkDeliveryResult {
  sms: DeliveryStatus;
  email: DeliveryStatus;
}

interface SendSecureLinkInput {
  phone?: string | null;
  email?: string | null;
  link: string;
  expiresAt: Date;
  organizationId?: string;
}

interface OrgNotificationConfig {
  resendApiKey?: string | null;
  resendFrom?: string | null;
  twilioSmsFrom?: string | null;
}

/**
 * Outbound notifications for the secure client link (Sprint 3).
 *
 * SMS: Twilio REST API (no SDK, plain fetch + Basic auth).
 * Email: Resend REST API — optional; skipped when RESEND_API_KEY is absent.
 *
 * Failures are logged and reported per channel but never thrown:
 * losing an SMS must not fail the whole secure-link flow.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Resolves an organization's notification config, falling back to the
   * platform-wide env values for any unset field.
   */
  private async loadOrgConfig(organizationId?: string): Promise<OrgNotificationConfig> {
    if (!organizationId) {
      return {};
    }
    try {
      const org = this.prisma.organization.findUnique({
        where: { id: organizationId },
        select: { resendApiKey: true, resendFrom: true, twilioSmsFrom: true },
      });
    return (await org) ?? {};
    } catch {
      return {};
    }
  }

  async sendSecureLink(input: SendSecureLinkInput): Promise<SecureLinkDeliveryResult> {
    const message = this.buildMessage(input.link, input.expiresAt);
    const orgConfig = await this.loadOrgConfig(input.organizationId);

    const [sms, email] = await Promise.all([
      input.phone ? this.sendSms(input.phone, message, orgConfig) : Promise.resolve<DeliveryStatus>('skipped'),
      input.email ? this.sendEmail(input.email, message, orgConfig) : Promise.resolve<DeliveryStatus>('skipped'),
    ]);

    return { sms, email };
  }

  private buildMessage(link: string, expiresAt: Date): string {
    const expiry = expiresAt.toLocaleDateString('fr-FR');
    return `Bonjour ! Voici votre lien sécurisé Assuvo pour compléter votre dossier d'assurance (valable jusqu'au ${expiry}) : ${link}`;
  }

  /**
   * Sends the final insurance contract as a PDF attachment (Sprint 5).
   * Returns 'skipped' when Resend is not configured so the broker can retry later.
   */
  async sendContractEmail(input: {
    to: string;
    clientName: string;
    organizationName: string;
    fileName: string;
    contentBase64: string;
    organizationId?: string;
  }): Promise<DeliveryStatus> {
    const orgConfig = await this.loadOrgConfig(input.organizationId);
    const apiKey = orgConfig.resendApiKey ?? this.config.get<string>('RESEND_API_KEY');
    if (!apiKey) {
      this.logger.warn('[notifications] Resend not configured, skipping contract email');
      return 'skipped';
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from:
            orgConfig.resendFrom ??
            this.config.get<string>('RESEND_FROM') ??
            'Assuvo <onboarding@resend.dev>',
          to: input.to,
          subject: `Votre contrat d'assurance — ${input.organizationName}`,
          text:
            `Bonjour ${input.clientName},\n\n` +
            `Vous trouverez en pièce jointe votre contrat d'assurance définitif.\n\n` +
            `Bien cordialement,\n${input.organizationName}`,
          attachments: [
            {
              filename: input.fileName,
              content: input.contentBase64,
            },
          ],
        }),
      });

      if (!response.ok) {
        const detail = await response.text();
        this.logger.error(`[notifications] contract email failed (${response.status}): ${detail.slice(0, 300)}`);
        return 'failed';
      }

      this.logger.log(`[notifications] contract email sent to ${input.to}`);
      return 'sent';
    } catch (error) {
      this.logger.error(`[notifications] contract email error: ${(error as Error).message}`);
      return 'failed';
    }
  }

  /**
   * Sprint 7 — sequenced reminder (SMS + email). Never throws: delivery
   * problems are reported in the result and logged.
   */
  async sendReminder(input: {
    phone?: string | null;
    email?: string | null;
    subject: string;
    body: string;
    organizationId?: string;
  }): Promise<{ sms: DeliveryStatus; email: DeliveryStatus }> {
    const orgConfig = await this.loadOrgConfig(input.organizationId);
    const [sms, email] = await Promise.all([
      input.phone ? this.sendSms(input.phone, input.body, orgConfig) : Promise.resolve<DeliveryStatus>('skipped'),
      input.email
        ? this.sendEmailTo(input.email, input.subject, input.body, orgConfig)
        : Promise.resolve<DeliveryStatus>('skipped'),
    ]);
    return { sms, email };
  }

  /**
   * Sends the Stripe payment link to the client once the dossier is validated.
   * Same channel handling as the secure link (never throws).
   */
  async sendPaymentLink(input: {
    phone?: string | null;
    email?: string | null;
    paymentUrl: string;
    clientName: string;
    organizationName: string;
    amount: string;
    organizationId?: string;
  }): Promise<{ sms: DeliveryStatus; email: DeliveryStatus }> {
    const message =
      `Bonjour ${input.clientName},\n\n` +
      `Votre dossier a été validé. Pour finaliser votre assurance, réglez ${input.amount} ` +
      `via ce lien de paiement sécurisé :\n${input.paymentUrl}\n\n` +
      `Bien cordialement,\n${input.organizationName}`;

    const orgConfig = await this.loadOrgConfig(input.organizationId);
    const [sms, email] = await Promise.all([
      input.phone ? this.sendSms(input.phone, message, orgConfig) : Promise.resolve<DeliveryStatus>('skipped'),
      input.email
        ? this.sendEmailTo(input.email, `Lien de paiement — ${input.organizationName}`, message, orgConfig)
        : Promise.resolve<DeliveryStatus>('skipped'),
    ]);
    return { sms, email };
  }

  private async sendSms(to: string, body: string, orgConfig: OrgNotificationConfig = {}): Promise<DeliveryStatus> {
    const sid = this.config.get<string>('TWILIO_ACCOUNT_SID');
    const token = this.config.get<string>('TWILIO_AUTH_TOKEN');
    const from = orgConfig.twilioSmsFrom ?? this.config.get<string>('TWILIO_SMS_FROM');

    if (!sid || !token || !from) {
      this.logger.warn('[notifications] Twilio SMS not configured, skipping SMS');
      return 'skipped';
    }

    try {
      const auth = Buffer.from(`${sid}:${token}`).toString('base64');
      const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ To: to, From: from, Body: body }),
      });

      if (!response.ok) {
        const detail = await response.text();
        this.logger.error(`[notifications] Twilio SMS failed (${response.status}): ${detail.slice(0, 300)}`);
        return 'failed';
      }

      this.logger.log(`[notifications] secure-link SMS sent to ${to}`);
      return 'sent';
    } catch (error) {
      this.logger.error(`[notifications] Twilio SMS error: ${(error as Error).message}`);
      return 'failed';
    }
  }

  private async sendEmail(to: string, message: string, orgConfig: OrgNotificationConfig = {}): Promise<DeliveryStatus> {
    return this.sendEmailTo(to, 'Votre lien sécurisé Assuvo', message, orgConfig);
  }

  private async sendEmailTo(
    to: string,
    subject: string,
    message: string,
    orgConfig: OrgNotificationConfig = {},
  ): Promise<DeliveryStatus> {
    const apiKey = orgConfig.resendApiKey ?? this.config.get<string>('RESEND_API_KEY');
    if (!apiKey) {
      this.logger.warn('[notifications] Resend not configured, skipping email');
      return 'skipped';
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from:
            orgConfig.resendFrom ??
            this.config.get<string>('RESEND_FROM') ??
            'Assuvo <onboarding@resend.dev>',
          to,
          subject,
          text: message,
        }),
      });

      if (!response.ok) {
        const detail = await response.text();
        this.logger.error(`[notifications] Resend email failed (${response.status}): ${detail.slice(0, 300)}`);
        return 'failed';
      }

      this.logger.log(`[notifications] email sent to ${to}`);
      return 'sent';
    } catch (error) {
      this.logger.error(`[notifications] Resend email error: ${(error as Error).message}`);
      return 'failed';
    }
  }
}
