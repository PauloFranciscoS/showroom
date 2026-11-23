/** Chaves cujo valor nunca deve ficar na auditoria (before/after). */
const SECRET_KEY = /pass(word)?|secret|token|api[-_]?key|authorization|refresh|credential|private[-_]?key/i;

/** Cópia profunda com segredos substituídos por "[redacted]" (sem mutar o original). */
export function redactSecrets(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map((v) => redactSecrets(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SECRET_KEY.test(k) && v !== null && v !== undefined && v !== '' ? '[redacted]' : redactSecrets(v, depth + 1);
  }
  return out;
}
