import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcryptjs';
import { PrismaClient, UserRole } from '../src/generated/prisma/client';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main(): Promise<void> {
  const email = 'admin@assuvo.local';
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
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