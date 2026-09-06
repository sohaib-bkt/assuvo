import { Module } from '@nestjs/common';
import { ScoringModule } from '../scoring/scoring.module';
import { OutboundWebhooksModule } from '../webhooks/outbound-webhooks.module';
import {
  VapiVoiceProvider,
  VOICE_CALL_PROVIDER,
} from './voice.provider';
import { VoiceService } from './voice.service';

@Module({
  imports: [ScoringModule, OutboundWebhooksModule],
  providers: [
    VoiceService,
    VapiVoiceProvider,
    { provide: VOICE_CALL_PROVIDER, useExisting: VapiVoiceProvider },
  ],
  exports: [VoiceService],
})
export class VoiceModule {}