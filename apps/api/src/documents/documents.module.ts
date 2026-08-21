import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { StorageModule } from '../storage/storage.module';
import { OcrModule } from './ocr/ocr.module';
import { DocumentVerificationService } from './document-verification.service';
import { DOCUMENT_OCR_QUEUE, DocumentOcrProcessor } from './document-ocr.processor';

@Module({
  imports: [
    StorageModule,
    OcrModule,
    BullModule.registerQueue({ name: DOCUMENT_OCR_QUEUE }),
  ],
  providers: [DocumentVerificationService, DocumentOcrProcessor],
  exports: [BullModule],
})
export class DocumentsModule {}
