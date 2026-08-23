import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { StorageModule } from '../storage/storage.module';
import { AuditModule } from '../audit/audit.module';
import { PaymentsModule } from '../payments/payments.module';
import { DocumentsModule } from '../documents/documents.module';
import { ScoringModule } from '../scoring/scoring.module';
import { OutboundWebhooksModule } from '../webhooks/outbound-webhooks.module';
import { ApplicationsController } from './applications.controller';
import { ApplicationsService } from './applications.service';

@Module({
  imports: [
    PrismaModule,
    NotificationsModule,
    StorageModule,
    AuditModule,
    PaymentsModule,
    DocumentsModule,
    ScoringModule,
    OutboundWebhooksModule,
  ],
  controllers: [ApplicationsController],
  providers: [ApplicationsService],
  exports: [ApplicationsService],
})
export class ApplicationsModule {}
