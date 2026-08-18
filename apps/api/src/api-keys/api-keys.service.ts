import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

export interface ApiKeyIssued {
  keyId: string;
  apiKey: string;
  organizationId: string;
}

@Injectable()
export class ApiKeysService {
  constructor(private readonly prisma: PrismaService) {}

  static hash(key: string): string {
    return createHash('sha256').update(key).digest('hex');
  }

  static generate(): string {
    return `sk_live_${randomBytes(24).toString('hex')}`;
  }

  async issue(organizationId: string, name = 'default'): Promise<ApiKeyIssued> {
    const key = ApiKeysService.generate();
    const record = await this.prisma.apiKey.create({
      data: {
        name,
        organizationId,
        keyHash: ApiKeysService.hash(key),
      },
    });
    return { keyId: record.id, apiKey: key, organizationId };
  }

  async verify(key: string): Promise<{ organizationId: string; keyId: string } | null> {
    const record = await this.prisma.apiKey.findUnique({
      where: { keyHash: ApiKeysService.hash(key) },
    });
    if (!record || !record.isActive) {
      return null;
    }
    await this.prisma.apiKey
      .update({ where: { id: record.id }, data: { lastUsedAt: new Date() } })
      .catch(() => undefined);
    return { organizationId: record.organizationId, keyId: record.id };
  }

  async listByOrganization(organizationId: string) {
    return this.prisma.apiKey.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, isActive: true, lastUsedAt: true, createdAt: true },
    });
  }

  async revoke(organizationId: string, id: string): Promise<void> {
    await this.prisma.apiKey.updateMany({
      where: { id, organizationId },
      data: { isActive: false },
    });
  }
}