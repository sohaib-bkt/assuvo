import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { VoiceModule } from '../voice/voice.module';
import { PricingModule } from '../pricing/pricing.module';
import { ApplicationsModule } from '../applications/applications.module';
import { AuditModule } from '../audit/audit.module';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { LEAD_CREATED_QUEUE } from '../public/leads/public-leads.service';
import { WebhooksController } from './webhooks.controller';
import { StripeWebhookController } from './stripe-webhook.controller';
import { WebhooksService } from './webhooks.service';
import { VapiWebhookGuard } from './vapi-webhook.guard';
import { OutboundWebhooksModule } from './outbound-webhooks.module';

@Module({
  imports: [
    ApiKeysModule,
    VoiceModule,
    PricingModule,
    ApplicationsModule,
    AuditModule,
    KnowledgeModule,
    OutboundWebhooksModule,
    BullModule.registerQueue({ name: LEAD_CREATED_QUEUE }),
  ],
  controllers: [WebhooksController, StripeWebhookController],
  providers: [WebhooksService, VapiWebhookGuard],
  exports: [WebhooksService],
})
export class WebhooksModule {}