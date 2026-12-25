-- CreateEnum
CREATE TYPE "DeviceSyncKind" AS ENUM ('HEALTH', 'CALENDAR');

-- AlterTable
ALTER TABLE "CalendarEvent" ADD COLUMN     "externalKey" TEXT;

-- AlterTable
ALTER TABLE "DailySteps" ALTER COLUMN "steps" DROP NOT NULL;

-- AlterTable
ALTER TABLE "DeviceToken" ADD COLUMN     "lastCalendarAt" TIMESTAMP(3),
ADD COLUMN     "lastError" TEXT,
ADD COLUMN     "lastHealthAt" TIMESTAMP(3),
ADD COLUMN     "lastStatus" TEXT,
ADD COLUMN     "rotatedAt" TIMESTAMP(3),
ADD COLUMN     "tokenPrefix" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "DeviceSyncLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceId" TEXT,
    "deviceName" TEXT NOT NULL,
    "kind" "DeviceSyncKind" NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "message" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeviceSyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DeviceSyncLog_userId_createdAt_idx" ON "DeviceSyncLog"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarEvent_userId_externalKey_key" ON "CalendarEvent"("userId", "externalKey");

-- AddForeignKey
ALTER TABLE "DeviceSyncLog" ADD CONSTRAINT "DeviceSyncLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceSyncLog" ADD CONSTRAINT "DeviceSyncLog_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "DeviceToken"("id") ON DELETE SET NULL ON UPDATE CASCADE;

