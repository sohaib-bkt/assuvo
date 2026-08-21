import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuditModule } from '../audit/audit.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PaymentsService } from './payments.service';
import { StripePaymentProvider } from './payments.provider';
import { PAYMENT_PROVIDER } from './payments.provider';

@Module({
  imports: [ConfigModule, PrismaModule, AuditModule],
  providers: [
    PaymentsService,
    { provide: PAYMENT_PROVIDER, useClass: StripePaymentProvider },
  ],
  exports: [PaymentsService],
})
export class PaymentsModule {}
