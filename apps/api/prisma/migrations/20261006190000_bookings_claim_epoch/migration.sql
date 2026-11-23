-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('scheduled', 'checked_in', 'cancelled', 'no_show', 'completed');

-- CreateEnum
CREATE TYPE "BookingSource" AS ENUM ('internal', 'api');

-- AlterTable
ALTER TABLE "Establishment" ADD COLUMN "apiKey" TEXT;

-- AlterTable
ALTER TABLE "ControlSlot" ADD COLUMN "claimEpoch" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "establishmentId" TEXT NOT NULL,
    "courtId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "customerName" TEXT NOT NULL,
    "customerPhone" TEXT,
    "customerEmail" TEXT,
    "notes" TEXT,
    "status" "BookingStatus" NOT NULL DEFAULT 'scheduled',
    "source" "BookingSource" NOT NULL DEFAULT 'internal',
    "externalId" TEXT,
    "courtSessionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Establishment_apiKey_key" ON "Establishment"("apiKey");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_courtSessionId_key" ON "Booking"("courtSessionId");

-- CreateIndex
CREATE INDEX "Booking_establishmentId_startsAt_idx" ON "Booking"("establishmentId", "startsAt");

-- CreateIndex
CREATE INDEX "Booking_courtId_startsAt_endsAt_idx" ON "Booking"("courtId", "startsAt", "endsAt");

-- CreateIndex
CREATE INDEX "Booking_courtId_status_idx" ON "Booking"("courtId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_establishmentId_externalId_key" ON "Booking"("establishmentId", "externalId");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_establishmentId_fkey" FOREIGN KEY ("establishmentId") REFERENCES "Establishment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_courtId_fkey" FOREIGN KEY ("courtId") REFERENCES "Court"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_courtSessionId_fkey" FOREIGN KEY ("courtSessionId") REFERENCES "CourtSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
