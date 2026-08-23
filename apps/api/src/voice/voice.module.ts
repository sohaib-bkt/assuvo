import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
    { provide: VOICE_CALL_PROVIDER, inject: [ConfigService], useFactory: (config: ConfigService) => new VapiVoiceProvider(config) },
  ],
  exports: [VoiceService],
})
export class VoiceModule {}