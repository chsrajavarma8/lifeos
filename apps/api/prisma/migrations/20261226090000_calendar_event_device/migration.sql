-- AlterTable
ALTER TABLE "CalendarEvent" ADD COLUMN     "deviceId" TEXT;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "DeviceToken"("id") ON DELETE SET NULL ON UPDATE CASCADE;

