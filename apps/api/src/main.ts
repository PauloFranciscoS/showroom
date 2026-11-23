// Sentry tem de ser carregado antes de qualquer outro módulo.
import './observability/instrument';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { assertEnv, corsOrigins } from './config/env';

async function bootstrap() {
  // Antes de qualquer módulo: sem segredos válidos a API não sobe.
  assertEnv();
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  const origins = corsOrigins();

  // API só devolve JSON e mídia: CSP restritiva; mídia é carregada pela TV noutro domínio (CORP cross-origin).
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.enableCors({
    origin: origins,
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.setGlobalPrefix('api');

  const http = app.getHttpAdapter().getInstance();
  if (http?.set) {
    http.set('trust proxy', 1);
  }

  const port = Number(process.env.PORT || 3001);
  await app.listen(port);
  app.get(Logger).log(`ArenaSport API listening on :${port}`, 'Bootstrap');
}

bootstrap().catch((err: unknown) => {
  // eslint-disable-next-line no-console
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
