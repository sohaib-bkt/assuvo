import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { DocumentRequirementsController } from './document-requirements.controller';
import { DocumentRequirementsService } from './document-requirements.service';

@Module({
  imports: [PrismaModule],
  controllers: [DocumentRequirementsController],
  providers: [DocumentRequirementsService],
})
export class DocumentRequirementsModule {}
