/** No browser, sempre same-origin (/api via rewrite Next → Nest). */
const API_URL =
  typeof window !== 'undefined'
    ? ''
    : process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

/**
 * Sessão do painel: cookie HttpOnly `as_session` definido pela API no login
 * (o JavaScript nunca vê o token). Escritas levam o cabeçalho anti-CSRF.
 */
export const CSRF_HEADER = 'x-arenasport-csrf';

/** Cabeçalhos para `fetch` manual (ex.: uploads FormData) — o cookie vai sozinho (same-origin). */
export function authHeaders(): Record<string, string> {
  return { [CSRF_HEADER]: '1' };
}

/** @deprecated a sessão está em cookie HttpOnly; mantido só por compatibilidade (devolve sempre null). */
export function getToken(): string | null {
  return null;
}

/** Remove resíduos do token antigo (localStorage) de versões anteriores. */
function clearLegacyToken() {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem('arenasport_token');
    } catch {
      // storage indisponível (modo privado): nada a limpar
    }
  }
}

/** Termina a sessão no servidor (apaga o cookie) e limpa o estado local. */
export async function logout(): Promise<void> {
  clearLegacyToken();
  // Sai da sala do estabelecimento antes de terminar a sessão.
  const { disconnectRealtime } = await import('./realtime');
  disconnectRealtime();
  await fetch(`${API_URL}/api/auth/logout`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(),
  }).catch(() => undefined);
}

export async function api<T = unknown>(
  path: string,
  options: RequestInit & { auth?: boolean } = {},
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set(CSRF_HEADER, '1');
  const res = await fetch(`${API_URL}/api${path}`, { credentials: 'same-origin', ...options, headers });
  if (res.status === 401 && options.auth !== false) {
    clearLegacyToken();
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
      window.location.href = '/login';
    }
    throw new Error('Não autorizado');
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const raw = err.message;
    const message = Array.isArray(raw) ? raw.join(', ') : raw || `Erro ${res.status}`;
    const error = new Error(message) as Error & { fields?: Record<string, string> };
    if (err.fields && typeof err.fields === 'object') error.fields = err.fields;
    throw error;
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export { API_URL };
