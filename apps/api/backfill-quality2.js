require('dotenv').config();
const { PrismaClient } = require('./dist/generated/prisma/client.js');
const { PrismaPg } = require('@prisma/adapter-pg');

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function check() {
  const calls = await prisma.call.findMany({
    where: { status: 'COMPLETED', messages: { some: {} } },
    include: { quality: true },
  });
  
  for (const call of calls) {
    console.log(`Call ${call.id} (${call.phoneNumber}): quality = ${call.quality ? `score ${call.quality.score} sentiment ${call.quality.sentiment}` : 'MISSING'}`);
  }
  
  await prisma.$disconnect();
}
check().catch(e => { console.error(e); process.exit(1); });
