import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../generated/prisma/client';
import { PlatformService } from './platform.service';
import {
  CreateOrganizationDto,
  UpdateOrganizationActiveDto,
  UpdateOrganizationConfigDto,
  UpdateOrganizationStripeDto,
  UpdateOrganizationVoiceDto,
} from './dto/organization.dto';

@ApiTags('platform')
@Controller('platform/organizations')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
export class PlatformOrganizationsController {
  constructor(private readonly platformService: PlatformService) {}

  @Get()
  list() {
    return this.platformService.listOrganizations();
  }

  @Post()
  create(@Body() dto: CreateOrganizationDto) {
    return this.platformService.createOrganization(dto);
  }

  @Patch(':id/active')
  setActive(@Param('id') id: string, @Body() dto: UpdateOrganizationActiveDto) {
    return this.platformService.setActive(id, dto);
  }

  @Patch(':id/voice')
  updateVoice(@Param('id') id: string, @Body() dto: UpdateOrganizationVoiceDto) {
    return this.platformService.updateVoice(id, dto);
  }

  @Patch(':id/stripe')
  updateStripe(@Param('id') id: string, @Body() dto: UpdateOrganizationStripeDto) {
    return this.platformService.updateStripe(id, dto);
  }

  @Get(':id/config')
  getConfig(@Param('id') id: string) {
    return this.platformService.getConfig(id);
  }

  @Patch(':id/config')
  updateConfig(@Param('id') id: string, @Body() dto: UpdateOrganizationConfigDto) {
    return this.platformService.updateConfig(id, dto);
  }
}