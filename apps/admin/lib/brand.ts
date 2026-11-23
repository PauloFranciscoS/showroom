/**
 * Marca e vertical do produto para esta instância do painel.
 *
 * Definidos em build (Next.js inlina `NEXT_PUBLIC_*`):
 * - NEXT_PUBLIC_BRAND_NAME   — nome exibido no topo, login e título da aba (default: ArenaSport)
 * - NEXT_PUBLIC_PRODUCT_MODE — `signage` esconde o que é de arena (quadras, agenda, placar)
 */
export const BRAND_NAME = process.env.NEXT_PUBLIC_BRAND_NAME?.trim() || 'ArenaSport';

export type ProductMode = 'arena' | 'signage';

export const PRODUCT_MODE: ProductMode =
  process.env.NEXT_PUBLIC_PRODUCT_MODE?.trim().toLowerCase() === 'signage' ? 'signage' : 'arena';

export const IS_SIGNAGE = PRODUCT_MODE === 'signage';

/** Página inicial após login: operação (arena) ou TVs de divulgação (sinalização). */
export const HOME_PATH = IS_SIGNAGE ? '/cadastros/displays' : '/dashboard';
