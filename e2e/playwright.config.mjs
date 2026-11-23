import { defineConfig } from '@playwright/test';
import { PORTS, URLS, apiEnv } from './env.mjs';

/**
 * E2E dos fluxos críticos com a stack real (API buildada + admin + TV + controlo).
 * Pré-requisitos: Postgres de teste a correr (ver docs/operacao.md) e `npm run build`.
 */
const viteEnv = { VITE_API_URL: URLS.api, VITE_WS_URL: URLS.api };

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.e2e\.mjs/,
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'report' }]] : 'list',
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: [
    {
      // Recria o banco E2E, migra e corre o bootstrap antes de subir a API.
      command: 'node ../../e2e/prepare-db.mjs && node dist/main.js',
      cwd: '../apps/api',
      url: `${URLS.api}/api/health`,
      env: apiEnv,
      timeout: 60_000,
      reuseExistingServer: false,
    },
    {
      command: `npx vite build --logLevel warn && npx vite preview --port ${PORTS.tv} --strictPort`,
      cwd: '../apps/tv',
      url: URLS.tv,
      env: viteEnv,
      timeout: 60_000,
      reuseExistingServer: false,
    },
    {
      command: `npx vite build --logLevel warn && npx vite preview --port ${PORTS.control} --strictPort`,
      cwd: '../apps/control',
      url: URLS.control,
      env: viteEnv,
      timeout: 60_000,
      reuseExistingServer: false,
    },
    {
      // Build próprio: em produção o socket é same-origin (gateway); aqui a API está noutra porta.
      command: `npx next build && npx next start -p ${PORTS.admin}`,
      cwd: '../apps/admin',
      url: `${URLS.admin}/login`,
      env: { API_INTERNAL_URL: URLS.api, NEXT_PUBLIC_WS_URL: URLS.api },
      timeout: 240_000,
      reuseExistingServer: false,
    },
  ],
});
