import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { validateEnv } from './config/env';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { LeadsModule } from './leads/leads.module';
import { HealthModule } from './health/health.module';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { PublicLeadsModule } from './public/leads/public-leads.module';
import { JobsModule } from './jobs/jobs.module';
import { PlatformModule } from './platform/platform.module';
import { VoiceModule } from './voice/voice.module';
import { PricingModule } from './pricing/pricing.module';
import { WebhooksModule } from './webhooks/webhooks.module';
import { OutboundWebhooksModule } from './webhooks/outbound-webhooks.module';
import { ApplicationsModule } from './applications/applications.module';
import { PublicApplicationsModule } from './public/applications/public-applications.module';
import { DocumentRequirementsModule } from './document-requirements/document-requirements.module';
import { FollowUpsModule } from './followups/followups.module';
import { ScoringModule } from './scoring/scoring.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { KnowledgeModule } from './knowledge/knowledge.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      envFilePath: ['.env', '../../.env'],
    }),
    BullModule.forRootAsync({
      useFactory: () => ({
        connection: {
          url: process.env.REDIS_URL ?? 'redis://localhost:6379',
        },
      }),
    }),
    PrismaModule,
    AuthModule,
    UsersModule,
    OrganizationsModule,
    LeadsModule,
    HealthModule,
    ApiKeysModule,
    PublicLeadsModule,
    JobsModule,
    PlatformModule,
    VoiceModule,
    PricingModule,
    WebhooksModule,
    OutboundWebhooksModule,
    ApplicationsModule,
    PublicApplicationsModule,
    DocumentRequirementsModule,
    FollowUpsModule,
    ScoringModule,
    AnalyticsModule,
    KnowledgeModule,
  ],
})
export class AppModule {}