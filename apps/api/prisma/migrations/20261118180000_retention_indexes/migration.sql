-- Fase 6: retenção apaga por data em lotes
CREATE INDEX IF NOT EXISTS "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX IF NOT EXISTS "ScoreEvent_createdAt_idx" ON "ScoreEvent"("createdAt");
