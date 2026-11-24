-- Signage: Unidades (Unit), agendamento de conteúdo (ContentSchedule), vínculo
-- dispositivo→unidade, versões de sincronização da TV e licença/plano do cliente.

-- Licença/plano no estabelecimento (travas: nº de unidades e dispositivos por unidade)
ALTER TABLE "Establishment" ADD COLUMN IF NOT EXISTS "licensePlan" TEXT NOT NULL DEFAULT 'standard';
ALTER TABLE "Establishment" ADD COLUMN IF NOT EXISTS "maxUnits" INTEGER NOT NULL DEFAULT 2;
ALTER TABLE "Establishment" ADD COLUMN IF NOT EXISTS "maxDevicesPerUnit" INTEGER NOT NULL DEFAULT 5;

-- Dispositivo (TV de divulgação): unidade + versões de sincronização
ALTER TABLE "DisplayScreen" ADD COLUMN IF NOT EXISTS "unitId" TEXT;
ALTER TABLE "DisplayScreen" ADD COLUMN IF NOT EXISTS "contentVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DisplayScreen" ADD COLUMN IF NOT EXISTS "syncedVersion" INTEGER NOT NULL DEFAULT 0;

-- Unidade (local/filial)
CREATE TABLE IF NOT EXISTS "Unit" (
  "id" TEXT NOT NULL,
  "establishmentId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "address" TEXT,
  "notes" TEXT,
  "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Unit_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "Unit_establishmentId_idx" ON "Unit"("establishmentId");

-- Agendamento de conteúdo (playlist → unidade por horário/dias)
CREATE TABLE IF NOT EXISTS "ContentSchedule" (
  "id" TEXT NOT NULL,
  "establishmentId" TEXT NOT NULL,
  "unitId" TEXT NOT NULL,
  "playlistId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "startMinute" INTEGER,
  "endMinute" INTEGER,
  "weekdays" INTEGER[],
  "priority" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ContentSchedule_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ContentSchedule_establishmentId_idx" ON "ContentSchedule"("establishmentId");
CREATE INDEX IF NOT EXISTS "ContentSchedule_unitId_idx" ON "ContentSchedule"("unitId");
CREATE INDEX IF NOT EXISTS "ContentSchedule_playlistId_idx" ON "ContentSchedule"("playlistId");

CREATE INDEX IF NOT EXISTS "DisplayScreen_unitId_idx" ON "DisplayScreen"("unitId");

-- Chaves estrangeiras
ALTER TABLE "Unit" ADD CONSTRAINT "Unit_establishmentId_fkey" FOREIGN KEY ("establishmentId") REFERENCES "Establishment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DisplayScreen" ADD CONSTRAINT "DisplayScreen_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContentSchedule" ADD CONSTRAINT "ContentSchedule_establishmentId_fkey" FOREIGN KEY ("establishmentId") REFERENCES "Establishment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentSchedule" ADD CONSTRAINT "ContentSchedule_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentSchedule" ADD CONSTRAINT "ContentSchedule_playlistId_fkey" FOREIGN KEY ("playlistId") REFERENCES "Playlist"("id") ON DELETE CASCADE ON UPDATE CASCADE;
