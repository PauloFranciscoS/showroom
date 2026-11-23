import type { NextConfig } from 'next';
import path from 'path';

/**
 * CSP do painel. O Next precisa de scripts/estilos inline; mesmo assim a política
 * bloqueia scripts e ligações a outros domínios, plugins e embeds em sites terceiros.
 * Só em produção (o modo dev usa eval).
 */
const wsOrigin = (() => {
  try {
    return process.env.NEXT_PUBLIC_WS_URL ? new URL(process.env.NEXT_PUBLIC_WS_URL).origin : '';
  } catch {
    return '';
  }
})();

const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  // Socket do painel: same-origin em produção; em dev/E2E a API pode estar noutra origem.
  `connect-src 'self'${wsOrigin ? ` ${wsOrigin} ${wsOrigin.replace(/^http/, 'ws')}` : ''}`,
  'frame-src https://www.youtube.com https://www.youtube-nocookie.com',
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname, '../..'),
  async headers() {
    if (process.env.NODE_ENV !== 'production') return [];
    return [{ source: '/:path*', headers: [{ key: 'Content-Security-Policy', value: csp }] }];
  },
};

export default nextConfig;
