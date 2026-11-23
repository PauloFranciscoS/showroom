-- AlterTable
ALTER TABLE "Establishment" ADD COLUMN IF NOT EXISTS "logoUrl" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "Playlist" (
    "id" TEXT NOT NULL,
    "establishmentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "items" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Playlist_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "DisplayScreen" ADD COLUMN IF NOT EXISTS "playlistId" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Playlist_establishmentId_idx" ON "Playlist"("establishmentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DisplayScreen_playlistId_idx" ON "DisplayScreen"("playlistId");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Playlist_establishmentId_fkey'
  ) THEN
    ALTER TABLE "Playlist"
      ADD CONSTRAINT "Playlist_establishmentId_fkey"
      FOREIGN KEY ("establishmentId") REFERENCES "Establishment"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DisplayScreen_playlistId_fkey'
  ) THEN
    ALTER TABLE "DisplayScreen"
      ADD CONSTRAINT "DisplayScreen_playlistId_fkey"
      FOREIGN KEY ("playlistId") REFERENCES "Playlist"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
