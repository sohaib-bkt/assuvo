import { DocumentStatus } from '../../generated/prisma/client';
import { IsEnum } from 'class-validator';

export class ReviewDocumentDto {
  @IsEnum(DocumentStatus)
  decision!: DocumentStatus;
}
