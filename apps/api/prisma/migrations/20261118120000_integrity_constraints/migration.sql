-- Fase 5 — integridade sob concorrência.
-- Partes em SQL manual (constraint de exclusão e índice único parcial) não são
-- modeladas pelo Prisma: NÃO as remova ao gerar migrações com `prisma migrate dev`.

-- Outbox: estado intermédio para claim atómico por worker
ALTER TYPE "NotificationStatus" ADD VALUE IF NOT EXISTS 'processing';
ALTER TABLE "NotificationOutbox" ADD COLUMN IF NOT EXISTS "lockedAt" TIMESTAMP(3);
ALTER TABLE "NotificationOutbox" ADD COLUMN IF NOT EXISTS "claimId" TEXT;

-- Lease dos workers periódicos (outbox, auto-start, expiração de sessões)
CREATE TABLE IF NOT EXISTS "WorkerLease" (
    "name" TEXT NOT NULL,
    "holder" TEXT NOT NULL,
    "lockedUntil" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WorkerLease_pkey" PRIMARY KEY ("name")
);

-- Índices para as consultas reais
CREATE INDEX IF NOT EXISTS "AuditLog_establishmentId_entityType_createdAt_idx" ON "AuditLog"("establishmentId", "entityType", "createdAt");
CREATE INDEX IF NOT EXISTS "ControlToken_sessionId_idx" ON "ControlToken"("sessionId");
CREATE INDEX IF NOT EXISTS "Match_sessionId_idx" ON "Match"("sessionId");
CREATE INDEX IF NOT EXISTS "NotificationOutbox_bookingId_idx" ON "NotificationOutbox"("bookingId");
-- Worker do outbox: só linhas pendentes, por data
CREATE INDEX IF NOT EXISTS "NotificationOutbox_pending_scheduledFor_idx"
  ON "NotificationOutbox"("scheduledFor") WHERE status = 'pending';
-- Auto-start: reservas ativas sem sessão
CREATE INDEX IF NOT EXISTS "Booking_active_startsAt_idx"
  ON "Booking"("startsAt") WHERE status IN ('scheduled', 'checked_in') AND "courtSessionId" IS NULL;

-- No máximo uma sessão ativa/pausada por quadra.
-- Se já houver duplicados (dados antigos), não falha o deploy: avisa e a aplicação
-- continua protegida pelo advisory lock. Corrigir os dados e reaplicar o CREATE.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "CourtSession"
    WHERE status IN ('active', 'paused')
    GROUP BY "courtId" HAVING COUNT(*) > 1
  ) THEN
    RAISE WARNING 'court_session_one_active não criado: há quadras com mais de uma sessão ativa';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS court_session_one_active
      ON "CourtSession"("courtId") WHERE status IN ('active', 'paused');
  END IF;
END $$;

-- Reservas ativas não se sobrepõem na mesma quadra (garantia no banco).
DO $$
BEGIN
  BEGIN
    CREATE EXTENSION IF NOT EXISTS btree_gist;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'btree_gist indisponível (%): booking_no_overlap não criado', SQLERRM;
    RETURN;
  END;

  IF EXISTS (
    SELECT 1 FROM "Booking" a
    JOIN "Booking" b
      ON a."courtId" = b."courtId" AND a.id < b.id
     AND a.status IN ('scheduled', 'checked_in') AND b.status IN ('scheduled', 'checked_in')
     AND tsrange(a."startsAt", a."endsAt", '[)') && tsrange(b."startsAt", b."endsAt", '[)')
  ) THEN
    RAISE WARNING 'booking_no_overlap não criado: já existem reservas sobrepostas';
  ELSIF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'booking_no_overlap') THEN
    ALTER TABLE "Booking" ADD CONSTRAINT booking_no_overlap
      EXCLUDE USING gist ("courtId" WITH =, tsrange("startsAt", "endsAt", '[)') WITH &&)
      WHERE (status IN ('scheduled', 'checked_in'));
  END IF;
END $$;
