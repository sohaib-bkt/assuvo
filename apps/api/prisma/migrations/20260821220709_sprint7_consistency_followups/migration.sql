-- CreateEnum
CREATE TYPE "FollowUpChannel" AS ENUM ('SMS', 'EMAIL', 'CALL');

-- CreateTable
CREATE TABLE "ConsistencyCheck" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "issues" JSONB,
    "checkedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConsistencyCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FollowUpLog" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "channel" "FollowUpChannel" NOT NULL,
    "stage" INTEGER NOT NULL,
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FollowUpLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ConsistencyCheck_applicationId_key" ON "ConsistencyCheck"("applicationId");

-- CreateIndex
CREATE INDEX "FollowUpLog_applicationId_idx" ON "FollowUpLog"("applicationId");

-- AddForeignKey
ALTER TABLE "ConsistencyCheck" ADD CONSTRAINT "ConsistencyCheck_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUpLog" ADD CONSTRAINT "FollowUpLog_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;
