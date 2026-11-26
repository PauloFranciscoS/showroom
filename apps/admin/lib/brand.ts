/**
 * Marca e vertical do produto para esta instância do painel.
 *
 * Duas marcas convivem:
 * - `PRODUCT_NAME` (GradeVivo) é a marca do **produto**. Fixa no código, aparece como
 *   assinatura na sidebar e no rodapé do painel.
 * - `BRAND_NAME` é a marca do **cliente** (a loja). Aparece no login, no título da aba
 *   e no nome do estabelecimento. Se o cliente subir um logo, ele assume o cabeçalho.
 *
 * Definidos em build (Next.js inlina `NEXT_PUBLIC_*`):
 * - NEXT_PUBLIC_BRAND_NAME   — nome do cliente (default: ArenaSport)
 * - NEXT_PUBLIC_PRODUCT_MODE — `signage` esconde o que é de arena (quadras, agenda, placar)
 */
export const BRAND_NAME = process.env.NEXT_PUBLIC_BRAND_NAME?.trim() || 'ArenaSport';

/** Marca do produto de sinalização. Ver `brand/README.md`. */
export const PRODUCT_NAME = 'GradeVivo';

/** Tagline do produto, para login e materiais. */
export const PRODUCT_TAGLINE = 'Gestão de conteúdo para TVs';

export type ProductMode = 'arena' | 'signage';

export const PRODUCT_MODE: ProductMode =
  process.env.NEXT_PUBLIC_PRODUCT_MODE?.trim().toLowerCase() === 'signage' ? 'signage' : 'arena';

export const IS_SIGNAGE = PRODUCT_MODE === 'signage';

/** Página inicial após login e destino do logo no menu/cabeçalho: o Dashboard em ambas as verticais. */
export const HOME_PATH = '/dashboard';
