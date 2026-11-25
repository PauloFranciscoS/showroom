<!-- Generated: 2026-11-24 | Token estimate: ~500 -->

# Admin — `apps/admin`

Next.js App Router. Marca: `lib/brand.ts` (`NEXT_PUBLIC_BRAND_NAME` / `PRODUCT_MODE`).  
Nav: `components/AppShell.tsx` (NAV + filtro `modes`).

## Rotas signage

| Rota | Componente | API |
|------|------------|-----|
| `/dashboard` | `SignageDashboard.tsx` | `GET /displays/status` |
| `/agendamento` | `app/agendamento/page.tsx` | schedules |
| `/cadastros/units` | `units/page.tsx` | units + license usage |
| `/cadastros/media` | media page | media |
| `/cadastros/playlists` | `PlaylistManager.tsx` | playlists |
| `/cadastros/displays` | displays page | displays pair/CRUD |
| `/users` | users page | users |
| `/settings` | `AmbienteTab`, `MidiaTab`, `LicencaTab`, … | establishments + license |
| `/login` | login | auth |

## Arena ainda por URL

`/agenda`, `/avaliacoes`, `/courts/[id]`, `/cadastros/courts`, `/cadastros/game-types`, `/media` (legada), `/feedback/[token]`.

## Libs

- `lib/api.ts` — cliente REST
- `lib/brand.ts` — nome/logo por instância
- `components/AppShell.tsx` — shell + menu
