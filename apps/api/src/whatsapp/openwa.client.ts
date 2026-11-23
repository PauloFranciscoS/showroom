export type OpenWaSession = {
  id?: string;
  sessionId?: string;
  name?: string;
  status?: string;
  state?: string;
};

const DEFAULT_OPENWA_BASE = 'http://openwa:2785';

/**
 * O baseUrl gravado no banco só é aceite se o host estiver na allowlist
 * (host de OPENWA_BASE_URL + OPENWA_ALLOWED_HOSTS). Evita SSRF via configuração.
 */
export function resolveOpenWaBase(cfgBase?: string, env: NodeJS.ProcessEnv = process.env): string {
  const envBase = (env.OPENWA_BASE_URL || DEFAULT_OPENWA_BASE).replace(/\/$/, '');
  const candidate = cfgBase?.trim();
  if (!candidate) return envBase;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error('OpenWA: URL base inválida');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('OpenWA: URL base deve ser http/https');
  }
  const allowed = new Set(
    [new URL(envBase).host, ...(env.OPENWA_ALLOWED_HOSTS || '').split(',')]
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );
  if (!allowed.has(url.host.toLowerCase())) {
    throw new Error(
      `OpenWA: host ${url.host} não autorizado. Use o host de OPENWA_BASE_URL ou adicione-o em OPENWA_ALLOWED_HOSTS.`,
    );
  }
  return candidate.replace(/\/$/, '');
}

function keyFromEnvOr(cfgKey?: string) {
  return cfgKey || process.env.OPENWA_API_KEY || '';
}

export class OpenWaClient {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
  ) {}

  static fromConfig(cfg?: { baseUrl?: string; apiKey?: string }) {
    const base = resolveOpenWaBase(cfg?.baseUrl);
    const key = keyFromEnvOr(cfg?.apiKey);
    if (!key) {
      throw new Error(
        'OpenWA: defina a API key em Configuração → WhatsApp ou OPENWA_API_KEY no servidor',
      );
    }
    return new OpenWaClient(base, key);
  }

  private async req<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}/api${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': this.apiKey,
        ...(init?.headers || {}),
      },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`OpenWA ${res.status}: ${text.slice(0, 400) || res.statusText}`);
    }
    if (res.status === 204) return undefined as T;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      return (await res.json()) as T;
    }
    return (await res.text()) as T;
  }

  createSession(name: string) {
    return this.req<OpenWaSession>('/sessions', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  }

  listSessions() {
    return this.req<OpenWaSession[] | { data?: OpenWaSession[] }>('/sessions');
  }

  startSession(sessionId: string) {
    return this.req(`/sessions/${encodeURIComponent(sessionId)}/start`, { method: 'POST' });
  }

  getSession(sessionId: string) {
    return this.req<OpenWaSession>(`/sessions/${encodeURIComponent(sessionId)}`);
  }

  async getQr(sessionId: string): Promise<{ qr?: string; data?: string; image?: string }> {
    const data = await this.req<unknown>(`/sessions/${encodeURIComponent(sessionId)}/qr`);
    if (typeof data === 'string') return { qr: data };
    if (data && typeof data === 'object') {
      return data as { qr?: string; data?: string; image?: string };
    }
    return {};
  }

  stopSession(sessionId: string) {
    return this.req(`/sessions/${encodeURIComponent(sessionId)}/stop`, { method: 'POST' }).catch(
      () =>
        this.req(`/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }).catch(
          () => undefined,
        ),
    );
  }

  sendText(sessionId: string, phoneDigits: string, text: string) {
    const chatId = phoneDigits.includes('@') ? phoneDigits : `${phoneDigits}@c.us`;
    return this.req(`/sessions/${encodeURIComponent(sessionId)}/messages/send-text`, {
      method: 'POST',
      body: JSON.stringify({ chatId, text }),
    });
  }
}
