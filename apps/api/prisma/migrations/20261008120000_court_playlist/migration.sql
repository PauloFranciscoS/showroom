-- AlterTable
ALTER TABLE "Court" ADD COLUMN IF NOT EXISTS "playlistId" TEXT;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Court" ADD CONSTRAINT "Court_playlistId_fkey" FOREIGN KEY ("playlistId") REFERENCES "Playlist"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE INDEX IF NOT EXISTS "Court_playlistId_idx" ON "Court"("playlistId");
