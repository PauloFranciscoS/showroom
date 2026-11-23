import { createHmac, timingSafeEqual } from 'crypto';
import { jwtSecret } from '../config/env';

/**
 * Chave de posse do controlo (HMAC do slot + claimEpoch).
 * O claimEpoch é um contador visível a quem tem o QR; a chave só é entregue ao
 * aparelho que assumiu o lado (claim direto ou handoff aprovado). Sem ela,
 * quem só tem o QR não consegue marcar pontos, resetar nem aprovar a própria tomada.
 */
export function claimKey(slotId: string, claimEpoch: number, key = jwtSecret()): string {
  return createHmac('sha256', key)
    .update(`control:${slotId}:${claimEpoch}`)
    .digest('base64url')
    .slice(0, 32);
}

export function verifyClaimKey(
  slotId: string,
  claimEpoch: number,
  provided: string | undefined,
  key = jwtSecret(),
): boolean {
  if (!provided) return false;
  const expected = Buffer.from(claimKey(slotId, claimEpoch, key));
  const got = Buffer.from(provided);
  return expected.length === got.length && timingSafeEqual(expected, got);
}
