-- Faixa informativa por playlist (substitui broadcastTickerMessage global do estabelecimento)
ALTER TABLE "Playlist" ADD COLUMN "tickerMessage" TEXT;

UPDATE "Playlist" p
SET "tickerMessage" = e."broadcastTickerMessage"
FROM "Establishment" e
WHERE p."establishmentId" = e.id
  AND p.id = e."defaultPlaylistId"
  AND e."broadcastTickerMessage" IS NOT NULL
  AND trim(e."broadcastTickerMessage") <> '';
