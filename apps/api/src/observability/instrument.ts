/**
 * Sentry (opcional): só ativa com SENTRY_DSN. Tem de ser importado antes de tudo no main.ts.
 * Sem PII: não envia IP, cabeçalhos de autenticação, cookies nem corpo dos pedidos.
 */
import * as Sentry from '@sentry/nestjs';

const dsn = process.env.SENTRY_DSN?.trim();

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || 'development',
    release: process.env.SENTRY_RELEASE || undefined,
    // Sem PII: nem utilizador, cookies, cabeçalhos, corpos ou query string.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || 0),
    beforeSend(event) {
      if (event.request) {
        delete event.request.cookies;
        delete event.request.data;
        if (event.request.headers) {
          for (const h of ['authorization', 'cookie', 'x-api-key', 'idempotency-key']) {
            delete event.request.headers[h];
          }
        }
        if (event.request.url) event.request.url = redactUrl(event.request.url);
        delete event.request.query_string;
      }
      return event;
    },
    // Transações e breadcrumbs (se tracing for ligado) também sem query/tokens no URL.
    beforeSendTransaction(event) {
      if (event.request?.url) event.request.url = redactUrl(event.request.url);
      if (event.transaction) event.transaction = redactUrl(event.transaction);
      return event;
    },
    beforeBreadcrumb(crumb) {
      const data = crumb.data as { url?: string } | undefined;
      if (data?.url) data.url = redactUrl(data.url);
      return crumb;
    },
  });
}

export const sentryEnabled = Boolean(dsn);

/**
 * Tira segredos de URLs para logs/erros: query string inteira (ex.: ?code= do OAuth,
 * ?secret=) e tokens de controlo/TV no caminho.
 */
export function redactUrl(url: string): string {
  const [path] = url.split('?');
  return path
    .replace(/(\/controls\/)[^/]+/, '$1:token')
    .replace(/(\/feedback\/)[^/]+/, '$1:token');
}
