import { Module } from '@nestjs/common';
import { LeadsController } from './leads.controller';
import { LeadsService } from './leads.service';
import { OutboundWebhooksModule } from '../webhooks/outbound-webhooks.module';

@Module({
  imports: [OutboundWebhooksModule],
  controllers: [LeadsController],
  providers: [LeadsService],
  exports: [LeadsService],
})
export class LeadsModule {}