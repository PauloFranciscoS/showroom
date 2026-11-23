-- Fase 7: logout e troca de senha invalidam tokens emitidos antes
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0;
