// Configuração partilhada do E2E (portas próprias, banco descartável).
export const E2E_DB_URL =
  process.env.E2E_DATABASE_URL || 'postgresql://arena:arena_test@localhost:55432/arena_e2e?schema=public';
export const PORTS = { admin: 3900, api: 3901, tv: 3902, control: 3903 };
export const URLS = {
  admin: `http://localhost:${PORTS.admin}`,
  api: `http://localhost:${PORTS.api}`,
  tv: `http://localhost:${PORTS.tv}`,
  control: `http://localhost:${PORTS.control}`,
};
export const ADMIN = { email: 'admin@arenasport.local', password: 'e2e-Admin-Password-123' };

export const apiEnv = {
  NODE_ENV: 'development',
  DATABASE_URL: E2E_DB_URL,
  PORT: String(PORTS.api),
  JWT_SECRET: 'e2e-only-jwt-secret-0123456789abcdef',
  CORS_ORIGIN: [URLS.admin, URLS.tv, URLS.control].join(','),
  CONTROL_BASE_URL: URLS.control,
  ADMIN_PUBLIC_URL: URLS.admin,
  ADMIN_PASSWORD: ADMIN.password,
  LOG_LEVEL: 'warn',
  // A bateria faz vários logins seguidos; em produção o limite é 5/min.
  LOGIN_THROTTLE_LIMIT: '100',
};
