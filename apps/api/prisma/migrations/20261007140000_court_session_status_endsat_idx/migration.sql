-- Index for expireDueSessions worker: status + endsAt
CREATE INDEX IF NOT EXISTS "CourtSession_status_endsAt_idx" ON "CourtSession"("status", "endsAt");
