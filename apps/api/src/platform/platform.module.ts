import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { PlatformOrganizationsController } from './platform.controller';
import { PlatformService } from './platform.service';

@Module({
  imports: [ApiKeysModule],
  controllers: [PlatformOrganizationsController],
  providers: [PlatformService],
})
export class PlatformModule {}