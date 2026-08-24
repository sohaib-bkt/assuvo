-- CreateTable
CREATE TABLE "CallQuality" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "sentiment" TEXT NOT NULL,
    "criteria" JSONB NOT NULL,
    "needsReview" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CallQuality_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CallQuality_callId_key" ON "CallQuality"("callId");

-- CreateIndex
CREATE INDEX "CallQuality_needsReview_idx" ON "CallQuality"("needsReview");

-- AddForeignKey
ALTER TABLE "CallQuality" ADD CONSTRAINT "CallQuality_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;
