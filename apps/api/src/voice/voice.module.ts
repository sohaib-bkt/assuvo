import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  VapiVoiceProvider,
  VOICE_CALL_PROVIDER,
} from './voice.provider';
import { VoiceService } from './voice.service';

@Module({
  providers: [
    VoiceService,
    { provide: VOICE_CALL_PROVIDER, inject: [ConfigService], useFactory: (config: ConfigService) => new VapiVoiceProvider(config) },
  ],
  exports: [VoiceService],
})
export class VoiceModule {}