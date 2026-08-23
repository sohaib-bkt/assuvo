import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/types/authenticated-user';
import { PrismaService } from '../prisma/prisma.service';
import { OutboundWebhookService } from './outbound-webhook.service';
import { CreateWebhookEndpointDto, UpdateWebhookEndpointDto } from './dto/webhook-endpoint.dto';

@ApiTags('webhook-endpoints')
@Controller('webhook-endpoints')
@UseGuards(JwtAuthGuard)
export class OutboundWebhooksController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbound: OutboundWebhookService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser) {
    const endpoints = await this.prisma.webhookEndpoint.findMany({
      where: { organizationId: user.organizationId },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { deliveries: true } },
        deliveries: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: { id: true, event: true, status: true, createdAt: true },
        },
      },
    });
    return endpoints.map(({ secret, ...endpoint }) => ({
      ...endpoint,
      secretPreview: `${secret.slice(0, 6)}…`,
    }));
  }

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateWebhookEndpointDto,
  ) {
    const endpoint = await this.prisma.webhookEndpoint.create({
      data: {
        organizationId: user.organizationId,
        url: dto.url,
        events: dto.events,
        secret: OutboundWebhookService.generateSecret(),
      },
    });
    // The secret is only ever returned once, at creation.
    return { ...endpoint, deliveries: [], _count: { deliveries: 0 } };
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateWebhookEndpointDto,
  ) {
    await this.assertOwned(id, user.organizationId);
    return this.prisma.webhookEndpoint.update({
      where: { id },
      data: {
        ...(dto.url ? { url: dto.url } : {}),
        ...(dto.events ? { events: dto.events } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  @Delete(':id')
  async remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    await this.assertOwned(id, user.organizationId);
    await this.prisma.webhookEndpoint.delete({ where: { id } });
    return { ok: true };
  }

  @Get(':id/deliveries')
  async deliveries(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const endpoint = await this.prisma.webhookEndpoint.findFirst({
      where: { id, organizationId: user.organizationId },
      select: { id: true },
    });
    if (!endpoint) {
      throw new NotFoundException('Endpoint introuvable');
    }
    const deliveries = await this.prisma.webhookDelivery.findMany({
      where: { endpointId: id },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
    return deliveries.map((d) => ({ ...d, payload: undefined }));
  }

  @Post(':id/deliveries/:deliveryId/replay')
  async replay(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('deliveryId') deliveryId: string,
  ) {
    const delivery = await this.prisma.webhookDelivery.findFirst({
      where: { id: deliveryId, endpointId: id, endpoint: { organizationId: user.organizationId } },
      select: { id: true },
    });
    if (!delivery) {
      throw new NotFoundException('Delivery introuvable');
    }
    await this.outbound.replay(deliveryId);
    return { ok: true };
  }

  private async assertOwned(id: string, organizationId: string) {
    const endpoint = await this.prisma.webhookEndpoint.findFirst({
      where: { id, organizationId },
      select: { id: true },
    });
    if (!endpoint) {
      throw new NotFoundException('Endpoint introuvable');
    }
  }
}
