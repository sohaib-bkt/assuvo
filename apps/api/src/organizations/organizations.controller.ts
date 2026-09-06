import { Body, Controller, Get, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/types/authenticated-user';
import { OrganizationsService } from './organizations.service';
import { UpdateOrganizationStripeDto, UpdateOrganizationVoiceDto } from '../platform/dto/organization.dto';
import { UpdateAssistantConfigDto } from './dto/assistant-config.dto';

@ApiTags('organizations')
@Controller('organizations')
@UseGuards(JwtAuthGuard)
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.organizationsService.getOwn(user.organizationId);
  }

  @Get('me/assistant-config')
  getAssistantConfig(@CurrentUser() user: AuthenticatedUser) {
    return this.organizationsService.getAssistantConfig(user.organizationId);
  }

  @Patch('me/assistant-config')
  updateAssistantConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateAssistantConfigDto,
  ) {
    return this.organizationsService.updateAssistantConfig(user.organizationId, dto);
  }

  @Get('me/voice-status')
  getVoiceStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.organizationsService.getVoiceStatus(user.organizationId);
  }

  @Post('me/voice-verify')
  verifyVoice(@CurrentUser() user: AuthenticatedUser) {
    return this.organizationsService.verifyVoice(user.organizationId);
  }

  /** @deprecated Use PATCH me/assistant-config instead. Kept for backward compatibility. */
  @Patch('me/voice')
  updateVoice(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateOrganizationVoiceDto) {
    return this.organizationsService.updateVoice(user.organizationId, dto);
  }

  @Get('me/stripe')
  getStripe(@CurrentUser() user: AuthenticatedUser) {
    return this.organizationsService.getStripe(user.organizationId);
  }

  @Patch('me/stripe')
  updateStripe(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateOrganizationStripeDto) {
    return this.organizationsService.updateStripe(user.organizationId, dto);
  }
}