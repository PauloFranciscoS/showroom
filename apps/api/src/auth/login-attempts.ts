/**
 * Bloqueio progressivo de login por e-mail (em memória — 1 instância da API).
 * Complementa o @Throttle por IP: trava ataques distribuídos a uma conta.
 */
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_WINDOW_MS = 15 * 60_000;
export const LOGIN_BASE_LOCK_MS = 60_000;
export const LOGIN_MAX_LOCK_MS = 30 * 60_000;

type Entry = { failures: number; firstAt: number; lockedUntil: number; locks: number };

export class LoginAttempts {
  private readonly map = new Map<string, Entry>();

  constructor(private readonly now: () => number = Date.now) {}

  /** ms restantes de bloqueio (0 = liberado). */
  lockedFor(key: string): number {
    const e = this.map.get(key);
    if (!e) return 0;
    return Math.max(0, e.lockedUntil - this.now());
  }

  recordFailure(key: string): void {
    const t = this.now();
    let e = this.map.get(key);
    if (!e || t - e.firstAt > LOGIN_WINDOW_MS) {
      e = { failures: 0, firstAt: t, lockedUntil: 0, locks: e?.locks ?? 0 };
    }
    e.failures += 1;
    if (e.failures >= LOGIN_MAX_FAILURES) {
      const lockMs = Math.min(LOGIN_BASE_LOCK_MS * 2 ** e.locks, LOGIN_MAX_LOCK_MS);
      e.lockedUntil = t + lockMs;
      e.locks += 1;
      e.failures = 0;
      e.firstAt = t;
    }
    this.map.set(key, e);
    this.gc(t);
  }

  recordSuccess(key: string): void {
    this.map.delete(key);
  }

  private gc(t: number) {
    if (this.map.size < 5000) return;
    for (const [k, e] of this.map) {
      if (e.lockedUntil < t && t - e.firstAt > LOGIN_WINDOW_MS) this.map.delete(k);
    }
  }
}
