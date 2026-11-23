/**
 * Entrypoint Coolify/Docker:
 * 1) resolve DATABASE_URL (explícita ou montada a partir de POSTGRES_*)
 * 2) aguarda Postgres (útil com DB em resource separado)
 * 3) prisma migrate deploy
 * 4) bootstrap admin + dados demo mínimos
 * 5) sobe a API
 */
const { spawnSync, spawn } = require('child_process');
const path = require('path');

function buildDatabaseUrl() {
  // DATABASE_URL explícita (ex.: string do Coolify Database) tem prioridade
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim()) {
    return;
  }
  if (process.env.POSTGRES_PASSWORD) {
    const user = encodeURIComponent(process.env.POSTGRES_USER || 'arenasport');
    const pass = encodeURIComponent(process.env.POSTGRES_PASSWORD);
    const db = encodeURIComponent(process.env.POSTGRES_DB || 'arenasport');
    const host = process.env.POSTGRES_HOST || 'postgres';
    const port = process.env.POSTGRES_PORT || '5432';
    process.env.DATABASE_URL = `postgresql://${user}:${pass}@${host}:${port}/${db}?schema=public`;
    return;
  }
  console.error('[entrypoint] Defina DATABASE_URL ou POSTGRES_PASSWORD (+ POSTGRES_HOST)');
  process.exit(1);
}

function parseDbHostPort() {
  if (process.env.POSTGRES_HOST) {
    return {
      host: process.env.POSTGRES_HOST,
      port: Number(process.env.POSTGRES_PORT || 5432),
    };
  }
  try {
    const u = new URL(process.env.DATABASE_URL);
    return { host: u.hostname, port: Number(u.port || 5432) };
  } catch {
    return { host: 'postgres', port: 5432 };
  }
}

function sleep(ms) {
  spawnSync(process.execPath, ['-e', `setTimeout(() => process.exit(0), ${Number(ms) || 0})`], {
    stdio: 'ignore',
  });
}

function waitForTcp(host, port, attempts = 40, delayMs = 2000) {
  for (let i = 1; i <= attempts; i++) {
    const ok = spawnSync(process.execPath, ['-e', `
      const net = require('net');
      const s = net.connect(${port}, ${JSON.stringify(host)}, () => { s.end(); process.exit(0); });
      s.on('error', () => process.exit(1));
      setTimeout(() => process.exit(1), 1500);
    `], { stdio: 'ignore' });
    if (ok.status === 0) {
      console.log(`[entrypoint] Postgres reachable at ${host}:${port}`);
      return;
    }
    console.log(`[entrypoint] Waiting for Postgres ${host}:${port} (${i}/${attempts})…`);
    sleep(delayMs);
  }
  console.error(`[entrypoint] Postgres não respondeu em ${host}:${port}`);
  process.exit(1);
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', env: process.env, shell: false });
  if (r.error) {
    console.error('[entrypoint]', r.error);
    process.exit(1);
  }
  if (r.status !== 0) {
    process.exit(r.status || 1);
  }
}

buildDatabaseUrl();

const { host, port } = parseDbHostPort();
waitForTcp(host, port);

const apiRoot = path.join(__dirname, '..');
process.chdir(apiRoot);

// RUN_MIGRATIONS=false em réplicas extra: as migrações correm num único sítio (passo de release).
// O Prisma Migrate já usa advisory lock, mas assim só uma instância tenta e o arranque das outras é mais rápido.
if (String(process.env.RUN_MIGRATIONS ?? 'true').toLowerCase() !== 'false') {
  run('npx', ['prisma', 'migrate', 'deploy']);
  run('node', [path.join(__dirname, 'ensure-admin-password.js')]);
} else {
  console.log('[entrypoint] RUN_MIGRATIONS=false — migrações e bootstrap ignorados nesta instância');
}

const mainJs = path.join(apiRoot, 'dist', 'main.js');
if (!require('fs').existsSync(mainJs)) {
  console.error(`[entrypoint] Ficheiro em falta: ${mainJs}`);
  console.error('[entrypoint] A imagem Docker foi construída sem o output do nest build (dist/main.js).');
  process.exit(1);
}

const child = spawn('node', ['dist/main.js'], {
  stdio: 'inherit',
  env: process.env,
});

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => child.kill(sig));
}

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
