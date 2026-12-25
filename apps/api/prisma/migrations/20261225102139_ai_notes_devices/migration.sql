-- CreateEnum
CREATE TYPE "AiJobStatus" AS ENUM ('PENDING', 'DONE', 'FAILED');

-- AlterTable
ALTER TABLE "DailySteps" ADD COLUMN     "activeEnergyKcal" DOUBLE PRECISION,
ADD COLUMN     "distanceKm" DOUBLE PRECISION,
ADD COLUMN     "flightsClimbed" INTEGER;

-- AlterTable
ALTER TABLE "Preferences" ADD COLUMN     "animationsEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "eventReminderMin" INTEGER DEFAULT 10,
ADD COLUMN     "ollamaModel" TEXT,
ADD COLUMN     "waterReminderMin" INTEGER,
ADD COLUMN     "weatherCity" TEXT NOT NULL DEFAULT 'Visakhapatnam',
ADD COLUMN     "weatherLat" DOUBLE PRECISION,
ADD COLUMN     "weatherLon" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "ThoughtNote" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "polished" TEXT,
    "summary" TEXT,
    "mood" TEXT,
    "aiStatus" "AiJobStatus" NOT NULL DEFAULT 'PENDING',
    "aiModel" TEXT,
    "aiError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ThoughtNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeviceToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeviceToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ThoughtNote_userId_createdAt_idx" ON "ThoughtNote"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceToken_tokenHash_key" ON "DeviceToken"("tokenHash");

-- CreateIndex
CREATE INDEX "DeviceToken_userId_idx" ON "DeviceToken"("userId");

-- AddForeignKey
ALTER TABLE "ThoughtNote" ADD CONSTRAINT "ThoughtNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceToken" ADD CONSTRAINT "DeviceToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
