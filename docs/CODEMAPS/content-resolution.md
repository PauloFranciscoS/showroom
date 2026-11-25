<!-- Generated: 2026-11-24 | Token estimate: ~450 -->

# Resolução de conteúdo

Implementação: `DisplaysService.buildState` + `SchedulesService.resolveActivePlaylistId`.

## Ordem

1. Agendamento ativo da **unidade** (fuso do establishment; maior `priority`)
2. `DisplayScreen.playlistId`
3. `Establishment.defaultPlaylistId`
4. JSON legado `DisplayScreen.playlist`

Janelas: minutos do dia; cruzam meia-noite; `weekdays` vazio = todos; `startsOn`/`endsOn` inclusivos no fuso local.

## Versões

| Campo | Quem escreve | Significado atual |
|-------|--------------|-------------------|
| `contentVersion` | mutações display/schedule/unit (parcial) | “conteúdo mudou no servidor” |
| `syncedVersion` | heartbeat/auth **antes** da TV aplicar | “servidor enviou” — **não** ack do cliente |

### Quem incrementa (hoje)

- Agendamento create/update/remove → `bumpUnit`
- Mudanças diretas no display (playlist própria, faixa, unit)

### Quem **não** incrementa (gap)

- `PlaylistsService.update/remove`
- Troca de playlist padrão do establishment
- Delete de Unit (schedules somem sem bump nas TVs)
- Transição automática de horário (só no próximo heartbeat o conteúdo muda; card “Desincronizadas” não reflete)

## Status dashboard

`GET /displays/status` — offline >90s; desync `syncedVersion < contentVersion`; resto ativa.
