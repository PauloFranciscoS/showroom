import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { E2E_DB_URL, apiEnv } from './env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const api = path.join(root, 'apps/api');

/**
 * Banco E2E do zero: recria, aplica migrações e corre o bootstrap (admin + quadra demo).
 * Salvaguardas: nome tem de ser exatamente `arena_e2e[_a-z0-9]*` e o host local (ou CI).
 */
export default async function prepareDb() {
  const url = new URL(E2E_DB_URL);
  const dbName = decodeURIComponent(url.pathname.slice(1));
  if (!/^arena_e2e[a-z0-9_]*$/.test(dbName)) {
    throw new Error(`Recuso apagar "${dbName}": o banco E2E tem de se chamar arena_e2e*`);
  }
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && process.env.CI !== 'true') {
    throw new Error(`Recuso apagar banco em ${url.hostname}: E2E só em host local ou no CI`);
  }

  const require = createRequire(path.join(api, 'package.json'));
  const { PrismaClient } = require('@prisma/client');
  const adminUrl = new URL(E2E_DB_URL);
  adminUrl.pathname = '/postgres';
  const prisma = new PrismaClient({ datasourceUrl: adminUrl.toString() });
  try {
    // Identificador validado acima e entre aspas: sem injeção.
    await prisma.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await prisma.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
  } finally {
    await prisma.$disconnect();
  }

  const env = { ...process.env, ...apiEnv };
  const prismaCli = path.join(root, 'node_modules', 'prisma', 'build', 'index.js');
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], { cwd: api, stdio: 'inherit', env });
  execFileSync(process.execPath, ['scripts/ensure-admin-password.js'], { cwd: api, stdio: 'inherit', env });
}

// Executado diretamente pelo webServer da API (o Playwright sobe os servidores antes do globalSetup).
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  await prepareDb();
}
