import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { StorageModule } from '../storage/storage.module';
import { AuditModule } from '../audit/audit.module';
import { OcrModule } from './ocr/ocr.module';
import { ConsistencyService } from './consistency.service';
import { DocumentVerificationService } from './document-verification.service';
import { DOCUMENT_OCR_QUEUE, DocumentOcrProcessor } from './document-ocr.processor';

@Module({
  imports: [
    StorageModule,
    AuditModule,
    OcrModule,
    BullModule.registerQueue({ name: DOCUMENT_OCR_QUEUE }),
  ],
  providers: [DocumentVerificationService, ConsistencyService, DocumentOcrProcessor],
  exports: [BullModule],
})
export class DocumentsModule {}
