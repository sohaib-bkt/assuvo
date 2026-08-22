import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { FollowUpService } from './follow-up.service';

export const FOLLOW_UP_SCAN_QUEUE = 'followup-scan';

@Injectable()
@Processor(FOLLOW_UP_SCAN_QUEUE)
export class FollowUpScanProcessor extends WorkerHost {
  private readonly logger = new Logger(FollowUpScanProcessor.name);

  constructor(private readonly followUpService: FollowUpService) {
    super();
  }

  async process(): Promise<void> {
    await this.followUpService.scan();
  }
}

/** Schedules the hourly scan exactly once (repeatable job keyed by id). */
@Injectable()
export class FollowUpScheduler implements OnModuleInit {
  private readonly logger = new Logger(FollowUpScheduler.name);

  constructor(@InjectQueue(FOLLOW_UP_SCAN_QUEUE) private readonly queue: Queue) {}

  async onModuleInit(): Promise<void> {
    // BullMQ v6 job scheduler: exactly-one hourly scan, survives restarts.
    await this.queue.upsertJobScheduler(
      'followup-hourly-scan',
      { every: 60 * 60 * 1000 },
      { name: 'scan' },
    );
    this.logger.log('[follow-up] hourly scan scheduled');
  }
}
