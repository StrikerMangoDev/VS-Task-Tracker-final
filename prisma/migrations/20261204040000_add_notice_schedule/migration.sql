-- AlterTable
ALTER TABLE "Notice" ADD COLUMN "startsAt" TIMESTAMP(3);
ALTER TABLE "Notice" ADD COLUMN "endsAt" TIMESTAMP(3);
ALTER TABLE "Notice" ADD COLUMN "dailyStartTime" TEXT;
ALTER TABLE "Notice" ADD COLUMN "dailyEndTime" TEXT;
