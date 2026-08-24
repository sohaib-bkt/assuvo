import { Global, Module } from '@nestjs/common';
import { CallSummaryService } from './call-summary.service';
import { CallQualityService } from './call-quality.service';
import { LeadScoreService } from './lead-score.service';

@Global()
@Module({
  providers: [LeadScoreService, CallSummaryService, CallQualityService],
  exports: [LeadScoreService, CallSummaryService, CallQualityService],
})
export class ScoringModule {}
