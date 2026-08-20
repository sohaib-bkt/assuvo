import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/types/authenticated-user';
import { OrganizationsService } from './organizations.service';
import { UpdateOrganizationVoiceDto } from '../platform/dto/organization.dto';

@ApiTags('organizations')
@Controller('organizations')
@UseGuards(JwtAuthGuard)
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.organizationsService.getOwn(user.organizationId);
  }

  @Patch('me/voice')
  updateVoice(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateOrganizationVoiceDto) {
    return this.organizationsService.updateVoice(user.organizationId, dto);
  }
}