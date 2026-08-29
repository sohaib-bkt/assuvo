-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "stripeSecretKey" TEXT,
ADD COLUMN     "stripeWebhookSecret" TEXT;
