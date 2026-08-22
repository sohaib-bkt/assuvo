import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { VoiceModule } from '../voice/voice.module';
import { AuditModule } from '../audit/audit.module';
import { FollowUpService } from './follow-up.service';
import {
  FOLLOW_UP_SCAN_QUEUE,
  FollowUpScanProcessor,
  FollowUpScheduler,
} from './follow-up.processor';

@Module({
  imports: [
    PrismaModule,
    NotificationsModule,
    VoiceModule,
    AuditModule,
    BullModule.registerQueue({ name: FOLLOW_UP_SCAN_QUEUE }),
  ],
  providers: [FollowUpService, FollowUpScanProcessor, FollowUpScheduler],
  exports: [FollowUpService],
})
export class FollowUpsModule {}
