import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PrismaModule } from '../prisma/prisma.module';
import { OutboundWebhooksController } from './outbound-webhooks.controller';
import {
  OutboundWebhookService,
  WEBHOOK_DELIVERY_QUEUE,
} from './outbound-webhook.service';
import { WebhookDeliveryProcessor } from './webhook-delivery.processor';

@Module({
  imports: [
    PrismaModule,
    BullModule.registerQueue({ name: WEBHOOK_DELIVERY_QUEUE }),
  ],
  controllers: [OutboundWebhooksController],
  providers: [OutboundWebhookService, WebhookDeliveryProcessor],
  exports: [OutboundWebhookService],
})
export class OutboundWebhooksModule {}
