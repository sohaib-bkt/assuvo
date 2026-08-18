import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ApiKeysModule } from '../../api-keys/api-keys.module';
import { PublicLeadsController } from './public-leads.controller';
import { PublicLeadsService, LEAD_CREATED_QUEUE } from './public-leads.service';

@Module({
  imports: [
    ApiKeysModule,
    BullModule.registerQueue({ name: LEAD_CREATED_QUEUE }),
  ],
  controllers: [PublicLeadsController],
  providers: [PublicLeadsService],
  exports: [PublicLeadsService],
})
export class PublicLeadsModule {}