# Briefing — Ajustes GradeVivo: YouTube com Áudio/Sem Anúncios e Persistência de Pareamento (Executado)

- Quando: 2026-12-03T00:00:00Z
- Modo: execução (Fases 1, 2 e 3 implementadas e testadas)
- Ideia: Ajustar reprodução automática com som para vídeos do YouTube em playlists, aplicar parâmetros anti-comerciais e anti-anúncios (inspiração AdBlock / @leanrea), garantir persistência de pareamento de TVs via volume Postgres no Coolify, e documentar em `docs/deploy.md`.

## Resumo das Implementações

1. **Fase 1 & 2: YouTube com Som, Autoplay e Blindagem Anti-Anúncios (`apps/tv/src/media.js`, `apps/tv/src/lobby.js`, `apps/tv/src/court/media.js`)**:
   - Removido o `muted: true` forçado. Os embeds do YouTube iniciam com áudio ativo (`muted: false`, `mute=0`) e autoplay (`autoplay=1`).
   - Aplicados parâmetros estritos de embed baseados no método `@leanrea` / AdBlock para sinalização comercial:
     - `rel=0` (sem vídeos recomendados externos)
     - `modestbranding=1` (sem logo do YouTube)
     - `iv_load_policy=3` (sem anotações/overlays)
     - `controls=0` (sem controles de player)
     - `disablekb=1` & `fs=0` (desativa teclado e tela cheia redundante)
   - Build da TV (`apps/tv`) compilado com sucesso (`vite build`).

2. **Fase 3: Persistência de Pareamento & Coolify (`docker-compose.coolify.josepan.yml`, `docs/deploy.md`)**:
   - Confirmado o mapeamento do volume nomeado persistente (`josepan_pg:/var/lib/postgresql/data`) para o Postgres, garantindo que os tokens de dispositivo (`DisplayScreen.deviceToken`) nunca sejam perdidos em atualizações ou rebuilds no Coolify.
   - Documentação de deploy atualizada em `docs/deploy.md`.

## Próximos Passos (Fase 4)
- Validação final no ambiente Showroom (`https://showroom.pfstech.com.br` e `https://tv-showroom.pfstech.com.br/?mode=display`) para demonstração ao cliente.
