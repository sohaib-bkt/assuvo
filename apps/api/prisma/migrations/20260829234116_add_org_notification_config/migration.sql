-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "resendApiKey" TEXT,
ADD COLUMN     "resendFrom" TEXT,
ADD COLUMN     "twilioSmsFrom" TEXT;
