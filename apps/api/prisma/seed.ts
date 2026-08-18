import { PrismaPg } from '@prisma/adapter-pg';
import { createHash, randomBytes } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaClient, UserRole } from '../src/generated/prisma/client';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function ensureApiKey(organizationId: string): Promise<void> {
  const existingKey = await prisma.apiKey.findFirst({
    where: { organizationId },
  });
  if (existingKey) {
    console.log('Seed: organization API key already exists, skipping issuance.');
    return;
  }

  const apiKey = `sk_live_${randomBytes(24).toString('hex')}`;
  await prisma.apiKey.create({
    data: {
      name: 'website-form',
      keyHash: createHash('sha256').update(apiKey).digest('hex'),
      organizationId,
    },
  });
  console.log('API key (save it now, not stored in plain text):');
  console.log(apiKey);
}

async function main(): Promise<void> {
  const email = 'admin@assuvo.local';
  const existing = await prisma.user.findUnique({
    where: { email },
    include: { organization: true },
  });

  if (existing) {
    await ensureApiKey(existing.organizationId);
    console.log('Seed: admin user already exists, skipping.');
    return;
  }

  const passwordHash = await bcrypt.hash('admin1234', 10);
  const organization = await prisma.organization.create({
    data: { name: 'Assuvo Demo' },
  });

  await prisma.user.create({
    data: {
      email,
      passwordHash,
      firstName: 'Admin',
      lastName: 'Assuvo',
      role: UserRole.ADMIN,
      organizationId: organization.id,
    },
  });

  await ensureApiKey(organization.id);
  console.log('Seed: created organization + admin user.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });