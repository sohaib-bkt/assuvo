import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { DocumentVerificationService } from './document-verification.service';

export const DOCUMENT_OCR_QUEUE = 'document-ocr';

export interface DocumentOcrJob {
  documentId: string;
}

@Injectable()
@Processor(DOCUMENT_OCR_QUEUE)
export class DocumentOcrProcessor extends WorkerHost {
  private readonly logger = new Logger(DocumentOcrProcessor.name);

  constructor(private readonly verificationService: DocumentVerificationService) {
    super();
  }

  async process(job: Job<DocumentOcrJob>): Promise<void> {
    const { documentId } = job.data;
    await this.verificationService.verify(documentId);
    this.logger.log(`[document-ocr] doc=${documentId} processed`);
  }
}
