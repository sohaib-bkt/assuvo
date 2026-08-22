import { Global, Module } from '@nestjs/common';
import { CallSummaryService } from './call-summary.service';
import { LeadScoreService } from './lead-score.service';

@Global()
@Module({
  providers: [LeadScoreService, CallSummaryService],
  exports: [LeadScoreService, CallSummaryService],
})
export class ScoringModule {}
