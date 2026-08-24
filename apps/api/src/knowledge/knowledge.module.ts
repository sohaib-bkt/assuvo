import { Module } from '@nestjs/common';
import { KnowledgeIngestionService } from './knowledge-ingestion.service';
import { KnowledgeQueryService } from './knowledge-query.service';
import { KnowledgeController } from './knowledge.controller';

@Module({
  providers: [KnowledgeIngestionService, KnowledgeQueryService],
  controllers: [KnowledgeController],
  exports: [KnowledgeIngestionService, KnowledgeQueryService],
})
export class KnowledgeModule {}