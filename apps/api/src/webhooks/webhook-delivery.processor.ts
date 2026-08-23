import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { createHmac } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { WEBHOOK_DELIVERY_QUEUE } from './outbound-webhook.service';

export interface WebhookDeliveryJob {
  deliveryId: string;
}

const REQUEST_TIMEOUT_MS = 10_000;

@Injectable()
@Processor(WEBHOOK_DELIVERY_QUEUE)
export class WebhookDeliveryProcessor extends WorkerHost {
  private readonly logger = new Logger(WebhookDeliveryProcessor.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async process(job: Job<WebhookDeliveryJob>): Promise<void> {
    const { deliveryId } = job.data;

    const delivery = await this.prisma.webhookDelivery.findUnique({
      where: { id: deliveryId },
      include: { endpoint: true },
    });
    if (!delivery) {
      return;
    }
    if (!delivery.endpoint.isActive) {
      await this.prisma.webhookDelivery.update({
        where: { id: deliveryId },
        data: { status: 'FAILED', error: 'Endpoint désactivé' },
      });
      return;
    }

    const body = JSON.stringify(delivery.payload);
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac('sha256', delivery.endpoint.secret)
      .update(`${timestamp}.${body}`)
      .digest('hex');

    const isFinalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);

    try {
      const response = await fetch(delivery.endpoint.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': 'Assuvo-Webhooks/1.0',
          'x-assuvo-event': delivery.event,
          'x-assuvo-delivery': delivery.id,
          'x-assuvo-signature': `t=${timestamp},v1=${signature}`,
        },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      await this.prisma.webhookDelivery.update({
        where: { id: deliveryId },
        data: {
          status: 'SUCCESS',
          attempts: job.attemptsMade + 1,
          responseStatus: response.status,
          error: null,
          deliveredAt: new Date(),
        },
      });
      this.logger.log(
        `[webhook-delivery] delivery=${deliveryId} event=${delivery.event} delivered (${response.status})`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (isFinalAttempt) {
        await this.prisma.webhookDelivery.update({
          where: { id: deliveryId },
          data: { status: 'FAILED', attempts: job.attemptsMade + 1, error: message },
        });
        this.logger.warn(
          `[webhook-delivery] delivery=${deliveryId} event=${delivery.event} permanently failed: ${message}`,
        );
        return;
      }
      // Non-final attempt: record progress and rethrow so BullMQ retries.
      await this.prisma.webhookDelivery
        .update({
          where: { id: deliveryId },
          data: { attempts: job.attemptsMade + 1, error: message },
        })
        .catch(() => undefined);
      throw error instanceof Error ? error : new Error(message);
    }
  }
}
