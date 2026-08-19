import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { LeadsProcessor } from './leads.processor';
import { LEAD_CREATED_QUEUE } from '../public/leads/public-leads.service';
import { VoiceModule } from '../voice/voice.module';

@Module({
  imports: [VoiceModule, BullModule.registerQueue({ name: LEAD_CREATED_QUEUE })],
  providers: [LeadsProcessor],
  exports: [],
})
export class JobsModule {}