require('dotenv').config();
const { PrismaClient } = require('./dist/generated/prisma/client.js');
const { PrismaPg } = require('@prisma/adapter-pg');
const { CallQualityService } = require('./dist/scoring/call-quality.service.js');

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const config = { get: (key) => process.env[key] };
const qualityService = new CallQualityService(prisma, config);

async function backfill() {
  const calls = await prisma.call.findMany({
    where: {
      status: 'COMPLETED',
      quality: null,
      messages: { some: {} },
    },
    select: { id: true, leadId: true, phoneNumber: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  });
  console.log(`Found ${calls.length} COMPLETED calls without quality analysis`);
  
  for (const call of calls) {
    console.log(`\nAnalyzing call ${call.id} (${call.phoneNumber})...`);
    const score = await qualityService.analyzeCall(call.id);
    console.log(`  Score: ${score ?? 'failed/skipped'}`);
  }
  
  await prisma.$disconnect();
  console.log('\nDone.');
}

backfill().catch(e => { console.error(e); process.exit(1); });
