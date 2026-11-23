import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  SECRET_PATHS,
  type SecretConfigKind,
  hasPlainSecrets,
  hashApiKey,
  isHashedApiKey,
  sealConfig,
} from '../common/secret-box';

/**
 * No arranque: cifra segredos legados em texto puro e converte API keys antigas em hash.
 * Idempotente — depois da primeira execução não altera nada.
 */
@Injectable()
export class SecretsMigrationService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SecretsMigrationService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    try {
      await this.run();
    } catch (e) {
      this.logger.error(`Migração de segredos falhou: ${e instanceof Error ? e.message : e}`);
    }
  }

  async run() {
    const ests = await this.prisma.establishment.findMany({
      select: { id: true, apiKey: true, mediaConfig: true, emailConfig: true, whatsappConfig: true },
    });
    let changed = 0;
    for (const est of ests) {
      const data: Prisma.EstablishmentUpdateInput = {};
      for (const kind of Object.keys(SECRET_PATHS) as SecretConfigKind[]) {
        const cfg = est[kind];
        if (cfg && hasPlainSecrets(kind, cfg)) {
          data[kind] = sealConfig(kind, cfg) as Prisma.InputJsonValue;
        }
      }
      if (est.apiKey && !isHashedApiKey(est.apiKey)) {
        data.apiKey = hashApiKey(est.apiKey);
      }
      if (Object.keys(data).length) {
        await this.prisma.establishment.update({ where: { id: est.id }, data });
        changed += 1;
      }
    }
    if (changed) this.logger.log(`Segredos cifrados/convertidos em ${changed} estabelecimento(s)`);
  }
}
