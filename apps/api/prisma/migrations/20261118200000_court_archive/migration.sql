-- Fase 7: quadras/modalidades arquivadas e histórico protegido (NO ACTION: apagar uma quadra com reservas/sessões/partidas falha; apagar o estabelecimento inteiro continua a funcionar em cascata)
ALTER TABLE "Booking" DROP CONSTRAINT "Booking_courtId_fkey";
ALTER TABLE "CourtSession" DROP CONSTRAINT "CourtSession_courtId_fkey";
ALTER TABLE "Match" DROP CONSTRAINT "Match_courtId_fkey";
ALTER TABLE "Court" ADD COLUMN IF NOT EXISTS    "archivedAt" TIMESTAMP(3);
ALTER TABLE "GameType" ADD COLUMN IF NOT EXISTS    "archivedAt" TIMESTAMP(3);
ALTER TABLE "CourtSession" ADD CONSTRAINT "CourtSession_courtId_fkey" FOREIGN KEY ("courtId") REFERENCES "Court"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_courtId_fkey" FOREIGN KEY ("courtId") REFERENCES "Court"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "Match" ADD CONSTRAINT "Match_courtId_fkey" FOREIGN KEY ("courtId") REFERENCES "Court"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
