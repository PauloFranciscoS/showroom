import type { Request, Response } from 'express';

/** Cookie de sessão do painel: HttpOnly (fora do alcance de JS/XSS), SameSite=Strict. */
export const SESSION_COOKIE = 'as_session';
/** Pedidos que alteram dados com sessão por cookie têm de trazer este cabeçalho (anti-CSRF). */
export const CSRF_HEADER = 'x-arenasport-csrf';
export const SESSION_MAX_AGE_MS = 8 * 60 * 60_000;

/** `Secure` por defeito em produção; `COOKIE_SECURE=false` só para acesso por http na LAN. */
function cookieSecure(): boolean {
  const v = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (v === 'true') return true;
  if (v === 'false') return false;
  return process.env.NODE_ENV === 'production';
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function readCookie(req: Pick<Request, 'headers'>, name: string): string | null {
  const raw = req.headers.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) {
      try {
        return decodeURIComponent(v.join('='));
      } catch {
        return null; // cookie malformado = sem sessão (nunca 500)
      }
    }
  }
  return null;
}

/**
 * Token do pedido: Bearer (clientes de API) ou cookie de sessão (painel).
 * Com cookie, métodos que alteram dados exigem o cabeçalho anti-CSRF — um site
 * terceiro não o consegue enviar sem passar no CORS.
 */
export function extractToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth?.startsWith('Bearer ')) {
    const t = auth.slice(7).trim();
    if (t && t !== 'null' && t !== 'undefined') return t;
  }
  const cookie = readCookie(req, SESSION_COOKIE);
  if (!cookie) return null;
  if (!SAFE_METHODS.has(req.method) && req.headers[CSRF_HEADER] !== '1') return null;
  return cookie;
}

export function setSessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: cookieSecure(),
    path: '/',
    maxAge: SESSION_MAX_AGE_MS,
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: 'strict',
    secure: cookieSecure(),
    path: '/',
  });
}
