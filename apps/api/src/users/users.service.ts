import { invalidateUserCache } from '../auth/jwt.strategy';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService, type AuditActor } from '../audit/audit.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(establishmentId: string) {
    return this.prisma.user.findMany({
      where: { establishmentId },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async create(establishmentId: string, dto: CreateUserDto, actor?: AuditActor) {
    const email = dto.email.toLowerCase().trim();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('E-mail já cadastrado');

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const created = await this.prisma.user.create({
      data: {
        email,
        name: dto.name.trim(),
        role: dto.role,
        passwordHash,
        establishmentId,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'create',
        entityType: 'User',
        entityId: created.id,
        summary: `Usuário criado: ${created.email}`,
        after: created,
      });
    }
    return created;
  }

  async update(establishmentId: string, id: string, dto: UpdateUserDto, actor?: AuditActor) {
    const user = await this.prisma.user.findFirst({ where: { id, establishmentId } });
    if (!user) throw new NotFoundException('Usuário não encontrado');

    if (dto.role && dto.role !== user.role) {
      await this.assertCanChangeRole(establishmentId, user, dto.role);
    }

    const data: { name?: string; role?: UserRole; passwordHash?: string; tokenVersion?: { increment: number } } = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.password) {
      data.passwordHash = await bcrypt.hash(dto.password, 10);
      // Troca de senha termina as sessões abertas desse utilizador.
      data.tokenVersion = { increment: 1 };
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Nada para atualizar');
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    // Papel/senha mudaram: a próxima chamada revalida no banco (sem esperar o cache).
    invalidateUserCache(id);
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'User',
        entityId: id,
        summary: `Usuário atualizado: ${updated.email}`,
        before: { id: user.id, name: user.name, role: user.role },
        after: updated,
      });
    }
    return updated;
  }

  async remove(establishmentId: string, id: string, actorId: string, actor?: AuditActor) {
    if (id === actorId) {
      throw new ForbiddenException('Não pode remover a própria conta');
    }

    const user = await this.prisma.user.findFirst({ where: { id, establishmentId } });
    if (!user) throw new NotFoundException('Usuário não encontrado');

    if (user.role === UserRole.owner) {
      const owners = await this.prisma.user.count({
        where: { establishmentId, role: UserRole.owner },
      });
      if (owners <= 1) {
        throw new ForbiddenException('Não pode remover o último administrador (owner)');
      }
    }

    await this.prisma.user.delete({ where: { id } });
    invalidateUserCache(id);
    if (actor) {
      await this.audit.log({
        actor,
        action: 'delete',
        entityType: 'User',
        entityId: id,
        summary: `Usuário removido: ${user.email}`,
        before: { id: user.id, email: user.email, role: user.role },
      });
    }
    return { ok: true };
  }

  private async assertCanChangeRole(
    establishmentId: string,
    user: { id: string; role: UserRole },
    nextRole: UserRole,
  ) {
    if (user.role === UserRole.owner && nextRole !== UserRole.owner) {
      const owners = await this.prisma.user.count({
        where: { establishmentId, role: UserRole.owner },
      });
      if (owners <= 1) {
        throw new ForbiddenException('Não pode rebaixar o último administrador (owner)');
      }
    }
  }
}
