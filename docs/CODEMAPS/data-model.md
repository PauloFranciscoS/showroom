<!-- Generated: 2026-11-24 | Token estimate: ~550 -->

# Data model — signage

Fonte: `apps/api/prisma/schema.prisma`  
Migration: `20261124120000_signage_units_schedules_license/`

## ER resumido

```
Establishment 1───N Unit 1───N DisplayScreen
                └──N ContentSchedule ──► Playlist
Establishment ── defaultPlaylistId ──► Playlist
Playlist.items JSON → MediaAsset ids (sem FK)
DisplayScreen.playlistId? → Playlist
DisplayScreen.playlist JSON (legado ids)
```

## Entidades

| Model | Campos-chave |
|-------|--------------|
| `Establishment` | timezone, defaultPlaylistId, mediaConfig, license* |
| `Unit` | name, address?, notes?, archivedAt? |
| `DisplayScreen` | unitId?, deviceToken, lastSeenAt, contentVersion, syncedVersion, playlistId?, message |
| `Playlist` | items JSON, tickerMessage |
| `MediaAsset` | filename, mimeType, url, storageProvider (sem size/hash/thumb) |
| `ContentSchedule` | unitId, playlistId, start/endMinute, weekdays[], startsOn/endsOn, priority, active |
| `PairingRequest` | code, expiresAt, consumedAt |

## Cascades / armadilhas

- Apagar Unit → schedules Cascade; TVs `unitId` SetNull
- `Playlist.items` sem FK → replace de mídia pode orphanar ids
- Arena legado permanece no schema (`Court`, `Booking`, `TvDevice`, …)
