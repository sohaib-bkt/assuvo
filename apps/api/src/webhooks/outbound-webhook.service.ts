import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { randomBytes } from 'crypto';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WebhookEventBody, WebhookEventType } from './webhook-events';

export const WEBHOOK_DELIVERY_QUEUE = 'webhook-delivery';

const DELIVERY_ATTEMPTS = 5;
const DELIVERY_BACKOFF_MS = 5_000;

@Injectable()
export class OutboundWebhookService {
  private readonly logger = new Logger(OutboundWebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(WEBHOOK_DELIVERY_QUEUE)
    private readonly queue: Queue<{ deliveryId: string }>,
  ) {}

  /**
   * Fan out an event to every active endpoint of the organization subscribed
   * to it. Never throws into the caller's flow — webhook failures must not
   * break business logic.
   */
  async emit(
    organizationId: string,
    event: WebhookEventType,
    data: Record<string, unknown>,
  ): Promise<void> {
    try {
      const endpoints = await this.prisma.webhookEndpoint.findMany({
        where: { organizationId, isActive: true, events: { has: event } },
        select: { id: true },
      });
      if (endpoints.length === 0) {
        return;
      }

      const body: WebhookEventBody = {
        event,
        createdAt: new Date().toISOString(),
        data,
      };

      for (const endpoint of endpoints) {
        const delivery = await this.prisma.webhookDelivery.create({
          data: {
            endpointId: endpoint.id,
            event,
            payload: body as unknown as Prisma.InputJsonValue,
          },
        });
        await this.queue.add(
          'deliver',
          { deliveryId: delivery.id },
          {
            attempts: DELIVERY_ATTEMPTS,
            backoff: { type: 'exponential', delay: DELIVERY_BACKOFF_MS },
            removeOnComplete: true,
            removeOnFail: false,
          },
        );
      }
      this.logger.log(`[outbound-webhook] event=${event} fanned out to ${endpoints.length} endpoint(s)`);
    } catch (error) {
      this.logger.warn(
        `[outbound-webhook] failed to enqueue event=${event}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Reset a delivery and re-enqueue it (manual replay from the dashboard). */
  async replay(deliveryId: string): Promise<void> {
    const delivery = await this.prisma.webhookDelivery.findUnique({
      where: { id: deliveryId },
    });
    if (!delivery) {
      throw new Error('Delivery introuvable');
    }
    await this.prisma.webhookDelivery.update({
      where: { id: deliveryId },
      data: { status: 'PENDING', error: null, responseStatus: null },
    });
    await this.queue.add(
      'deliver',
      { deliveryId },
      {
        attempts: DELIVERY_ATTEMPTS,
        backoff: { type: 'exponential', delay: DELIVERY_BACKOFF_MS },
        removeOnComplete: true,
        removeOnFail: false,
      },
    );
  }

  static generateSecret(): string {
    return randomBytes(32).toString('hex');
  }

  static get queueAttempts(): number {
    return DELIVERY_ATTEMPTS;
  }
}
