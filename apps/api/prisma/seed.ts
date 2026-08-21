import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { createHash, randomBytes } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaClient, UserRole } from '../src/generated/prisma/client';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const PLATFORM_ORG_NAME = 'Assuvo SaaS';
const PLATFORM_USER = { email: 'super@assuvo.local', password: 'superadmin1234' };
const BROKERS = [
  {
    orgName: 'Demo Courtier',
    user: { email: 'broker@assuvo.local', password: 'broker1234' },
    twilioNumber: '+3312345678',
    vapiAssistantId: '',
    autoPriceCents: 89900,
  },
  {
    orgName: 'Second Courtier',
    user: { email: 'courtier2@assuvo.local', password: 'broker2345' },
    twilioNumber: null,
    vapiAssistantId: null,
    autoPriceCents: 74900,
  },
];

async function ensureApiKey(organizationId: string, name: string): Promise<void> {
  const existingKey = await prisma.apiKey.findFirst({ where: { organizationId } });
  if (existingKey) {
    console.log(`Seed: API key for "${name}" already exists, skipping issuance.`);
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
  console.log(`API key for "${name}" (save it now, not stored in plain text):`);
  console.log(apiKey);
}

async function ensurePlatformOrganization(): Promise<string> {
  const platform = await prisma.organization.findFirst({
    where: { name: PLATFORM_ORG_NAME },
  });
  if (platform) {
    return platform.id;
  }
  const created = await prisma.organization.create({ data: { name: PLATFORM_ORG_NAME } });
  return created.id;
}

async function ensureUser(
  organizationId: string,
  email: string,
  password: string,
  role: UserRole,
  firstName?: string,
): Promise<void> {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`Seed: user ${email} already exists, skipping.`);
    return;
  }
  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.user.create({
    data: { email, passwordHash, firstName, role, organizationId },
  });
  console.log(`Seed: created user ${email} (${role}).`);
}

async function ensurePricingRule(
  organizationId: string,
  insuranceType: string,
  priceCents: number,
): Promise<void> {
  const existing = await prisma.pricingRule.findUnique({
    where: { organizationId_insuranceType: { organizationId, insuranceType } },
  });
  if (existing) {
    console.log(`Seed: pricing rule AUTO for ${organizationId} already exists, skipping.`);
    return;
  }
  await prisma.pricingRule.create({
    data: { organizationId, insuranceType, priceCents },
  });
  console.log(`Seed: created AUTO pricing rule (${priceCents / 100} €) for ${organizationId}.`);
}

const AUTO_DOCUMENT_REQUIREMENTS = [
  { name: 'Carte grise', description: "Certificat d'immatriculation du véhicule à assurer." },
  { name: 'Permis de conduire', description: 'Permis du conducteur principal (recto/verso).' },
  { name: 'Relevé information', description: "Relevé d'informations délivré par votre assureur actuel." },
  { name: 'Justificatif de domicile', description: 'Facture ou quittance de moins de 3 mois.' },
];

async function ensureDocumentRequirements(organizationId: string): Promise<void> {
  for (const requirement of AUTO_DOCUMENT_REQUIREMENTS) {
    const existing = await prisma.documentRequirement.findFirst({
      where: { organizationId, insuranceType: 'AUTO', name: requirement.name },
    });
    if (existing) {
      continue;
    }
    await prisma.documentRequirement.create({
      data: {
        organizationId,
        insuranceType: 'AUTO',
        name: requirement.name,
        description: requirement.description,
      },
    });
    console.log(`Seed: created document requirement "${requirement.name}" (AUTO).`);
  }
}

async function main(): Promise<void> {
  // 1. Plateform org + SUPER_ADMIN (Admin SaaS)
  const platformOrgId = await ensurePlatformOrganization();
  await ensureUser(
    platformOrgId,
    PLATFORM_USER.email,
    PLATFORM_USER.password,
    UserRole.SUPER_ADMIN,
    'Super',
  );
  console.log('Seed: platform org + SUPER_ADMIN ready.');

  // 2. Broker orgs + COURTIER users + API keys + pricing grids
  for (const broker of BROKERS) {
    let org = await prisma.organization.findFirst({
      where: { name: broker.orgName, id: { not: platformOrgId } },
    });
    if (!org) {
      org = await prisma.organization.create({
        data: {
          name: broker.orgName,
          twilioNumber: broker.twilioNumber,
          vapiAssistantId: broker.vapiAssistantId,
        },
      });
      console.log(`Seed: created organization "${broker.orgName}".`);
    }
    await ensureUser(org.id, broker.user.email, broker.user.password, UserRole.COURTIER, 'Courtier');
    await ensureApiKey(org.id, broker.orgName);
    await ensurePricingRule(org.id, 'AUTO', broker.autoPriceCents);
    await ensureDocumentRequirements(org.id);
  }

  console.log('\nSeed: done. Logins:');
  console.log(`  SUPER_ADMIN  ${PLATFORM_USER.email} / ${PLATFORM_USER.password}`);
  for (const broker of BROKERS) {
    console.log(`  Courtier     ${broker.user.email} / ${broker.user.password}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });