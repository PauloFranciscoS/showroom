<!-- Generated: 2026-11-24 | Token estimate: ~450 -->

# TV — `apps/tv`

Vite + JS. Entrada: `src/main.js`. Display: `?mode=display`.

## Máquina de estados

```
boot → pairing (código) → PAIRED + deviceToken
     → loop heartbeat 15s → aplica state (lobby.js)
     ← TV_UNPAIRED (socket) → re-pair
```

## Arquivos

| File | Papel |
|------|-------|
| `main.js` | Boot / modo |
| `pairing.js` | Código + socket pairing |
| `heartbeat.js` | POST heartbeat; `handleSessionLost` se !ok |
| `lobby.js` | Render playlist divulgação |
| `media.js` | Playback itens |
| `binding-watch.js` | Watch vínculo |
| `court/*` | Placar (arena) |

## Contrato do state (resumo)

Vem de `DisplaysService.buildState()`: playlist resolvida, ticker, `licenseBlocked`, versões.  
TV **não** lê `contentVersion` nem manda `appliedVersion`.  
TV **ignora** `licenseBlocked` (só recebe playlist vazia).

## Canal

- Conteúdo: **polling REST** (heartbeat)
- Socket: pareamento + revoke apenas
- Mídia: `/api/media/playback/:id` (proxy R2)
- Sem Service Worker / cache offline
