/**
 * Smoke de contrato local — executado manualmente com a API no ar:
 *   npm run test -w @arenasport/api
 * Se a API não estiver em :3001, o suite é ignorado.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.API_URL || 'http://localhost:3001/api';

async function tryFetch(path: string, init?: RequestInit) {
  try {
    const res = await fetch(`${BASE}${path}`, init);
    return res;
  } catch {
    return null;
  }
}

describe('api smoke (optional live)', () => {
  it('health responds when API is up', async () => {
    const res = await tryFetch('/health');
    if (!res) {
      // ambiente sem API — não falha CI offline
      return;
    }
    assert.equal(res.status, 200);
    const body = (await res.json()) as { ok: boolean };
    assert.equal(body.ok, true);
  });
});
