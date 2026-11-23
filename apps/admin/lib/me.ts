import { api } from './api';

export type Me = {
  id: string;
  name: string;
  email: string;
  role: 'owner' | 'admin' | 'operator';
  establishment: { id: string; name: string; slug?: string; logoUrl?: string | null };
};

let cache: { data: Me; at: number } | null = null;
let inflight: Promise<Me> | null = null;

const TTL_MS = 60_000;

/** Deduplica `/auth/me` entre AppShell e páginas (cache 60s + in-flight). */
export async function fetchMe(opts?: { force?: boolean }): Promise<Me> {
  if (!opts?.force && cache && Date.now() - cache.at < TTL_MS) {
    return cache.data;
  }
  if (inflight) return inflight;
  inflight = api<Me>('/auth/me')
    .then((data) => {
      cache = { data, at: Date.now() };
      return data;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function clearMeCache() {
  cache = null;
  inflight = null;
}
