import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OCR_PROVIDER } from './ocr.provider';
import { HeuristicOcrProvider, MistralOcrProvider } from './ocr.providers';

@Module({
  providers: [
    HeuristicOcrProvider,
    MistralOcrProvider,
    {
      provide: OCR_PROVIDER,
      useFactory: (heuristic: HeuristicOcrProvider, mistral: MistralOcrProvider, config: ConfigService) =>
        MistralOcrProvider.isConfigured(config) ? mistral : heuristic,
      inject: [HeuristicOcrProvider, MistralOcrProvider, ConfigService],
    },
  ],
  exports: [OCR_PROVIDER],
})
export class OcrModule {}
