import { createHmac, timingSafeEqual } from 'crypto';
import { jwtSecret } from '../config/env';

/**
 * Segredo de pareamento derivado (HMAC) do código + expiração.
 * Só quem pediu o código (a TV) o recebe; é exigido para entrar na sala
 * `pairing:<code>`, onde o deviceToken é entregue. Sem segredo, adivinhar
 * o código curto não dá acesso ao token.
 */
export function pairingSecret(code: string, expiresAt: Date, key = jwtSecret()): string {
  return createHmac('sha256', key)
    .update(`pairing:${code.toUpperCase()}:${expiresAt.toISOString()}`)
    .digest('base64url');
}

export function verifyPairingSecret(
  code: string,
  expiresAt: Date,
  provided: string,
  key = jwtSecret(),
): boolean {
  if (!provided) return false;
  const expected = Buffer.from(pairingSecret(code, expiresAt, key));
  const got = Buffer.from(provided);
  return expected.length === got.length && timingSafeEqual(expected, got);
}
