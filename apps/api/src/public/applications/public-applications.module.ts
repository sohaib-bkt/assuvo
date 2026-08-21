import { Module } from '@nestjs/common';
import { ApplicationsModule } from '../../applications/applications.module';
import { PublicApplicationsController } from './public-applications.controller';

@Module({
  imports: [ApplicationsModule],
  controllers: [PublicApplicationsController],
})
export class PublicApplicationsModule {}
