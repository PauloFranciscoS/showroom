/** Configuração e constantes do cliente de TV. */

/** URL base da API REST. */
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
/** URL do servidor socket.io (por omissão, a mesma da API). */
export const WS_URL = import.meta.env.VITE_WS_URL || API_URL;

/** Nome da marca do cliente, exibido na TV (título da aba e tela de pareamento). */
export const BRAND_NAME = import.meta.env.VITE_BRAND_NAME || 'ArenaSport';
/** Marca do produto de sinalização. Ver `brand/README.md`. */
export const PRODUCT_NAME = 'GradeVivo';
/** Vertical: `signage` ajusta os textos de pareamento (divulgação em vez de quadra). */
export const PRODUCT_MODE =
  (import.meta.env.VITE_PRODUCT_MODE || 'arena').toLowerCase() === 'signage' ? 'signage' : 'arena';

/** Chave de localStorage do token de TV de divulgação. */
export const DISPLAY_TOKEN_KEY = 'arenasport_display_token';
/** Chave de localStorage do token de TV de quadra. */
export const COURT_TOKEN_KEY = 'arenasport_tv_device_token';

/** Janela em que o alerta "faltam 10 minutos" dispara. */
export const TEN_MIN_MS = 10 * 60 * 1000;
/** Tempo que o alerta de sessão fica visível. */
export const ALERT_VISIBLE_MS = 9_000;
/** Largura (px) dos QR codes dos controles. */
export const QR_PX = 200;
/** Intervalo da vigilância de vínculo (quadra ↔ divulgação). */
export const BINDING_WATCH_MS = 30_000;
/** Intervalo do heartbeat (quadra e divulgação). */
export const HEARTBEAT_MS = 15_000;
