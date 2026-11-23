import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { redactSecrets } from './redact.util';

export type AuditActor = {
  userId?: string;
  email?: string;
  establishmentId: string;
};

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(input: {
    actor: AuditActor;
    action: 'create' | 'update' | 'delete' | string;
    entityType: string;
    entityId?: string | null;
    summary: string;
    before?: unknown;
    after?: unknown;
  }) {
    return this.prisma.auditLog.create({
      data: {
        establishmentId: input.actor.establishmentId,
        actorUserId: input.actor.userId || null,
        actorEmail: input.actor.email || null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId || null,
        summary: input.summary,
        // Senhas, tokens e chaves nunca entram na trilha de auditoria.
        before:
          input.before === undefined
            ? undefined
            : (redactSecrets(input.before) as Prisma.InputJsonValue),
        after:
          input.after === undefined ? undefined : (redactSecrets(input.after) as Prisma.InputJsonValue),
      },
    });
  }

  list(establishmentId: string, take = 100, entityType?: string) {
    return this.prisma.auditLog.findMany({
      where: {
        establishmentId,
        ...(entityType ? { entityType } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }
}
