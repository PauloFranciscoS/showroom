ALTER TABLE "Establishment" ADD COLUMN "defaultPlaylistId" TEXT;

ALTER TABLE "Establishment"
  ADD CONSTRAINT "Establishment_defaultPlaylistId_fkey"
  FOREIGN KEY ("defaultPlaylistId") REFERENCES "Playlist"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Establishment_defaultPlaylistId_idx" ON "Establishment"("defaultPlaylistId");
