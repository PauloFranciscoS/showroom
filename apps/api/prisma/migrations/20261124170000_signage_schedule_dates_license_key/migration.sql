-- Datas de campanha no agendamento (entrada/saída por data) e chave/estado de licença.
-- Aditiva e idempotente — segura em bases existentes.

-- ContentSchedule: janela de datas (campanha futura)
ALTER TABLE "ContentSchedule" ADD COLUMN IF NOT EXISTS "startsOn" DATE;
ALTER TABLE "ContentSchedule" ADD COLUMN IF NOT EXISTS "endsOn" DATE;

-- Establishment: chave e estado de licença (inadimplência/expiração)
ALTER TABLE "Establishment" ADD COLUMN IF NOT EXISTS "licenseKey" TEXT;
ALTER TABLE "Establishment" ADD COLUMN IF NOT EXISTS "licenseStatus" TEXT NOT NULL DEFAULT 'active';
ALTER TABLE "Establishment" ADD COLUMN IF NOT EXISTS "licenseExpiresAt" TIMESTAMP(3);
ALTER TABLE "Establishment" ADD COLUMN IF NOT EXISTS "licensedTo" TEXT;
ALTER TABLE "Establishment" ADD COLUMN IF NOT EXISTS "licenseValidatedAt" TIMESTAMP(3);
