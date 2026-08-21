import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { VoiceModule } from '../voice/voice.module';
import { PricingModule } from '../pricing/pricing.module';
import { ApplicationsModule } from '../applications/applications.module';
import { LEAD_CREATED_QUEUE } from '../public/leads/public-leads.service';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';
import { VapiWebhookGuard } from './vapi-webhook.guard';

@Module({
  imports: [
    ApiKeysModule,
    VoiceModule,
    PricingModule,
    ApplicationsModule,
    BullModule.registerQueue({ name: LEAD_CREATED_QUEUE }),
  ],
  controllers: [WebhooksController],
  providers: [WebhooksService, VapiWebhookGuard],
  exports: [WebhooksService],
})
export class WebhooksModule {}