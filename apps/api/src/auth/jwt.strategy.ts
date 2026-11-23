import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-jwt';
import { extractToken } from './session-cookie';
import { PrismaService } from '../prisma/prisma.service';
import { jwtSecret } from '../config/env';

type JwtPayload = {
  sub: string;
  email: string;
  role: string;
  establishmentId: string;
  /** tokenVersion do utilizador quando o token foi emitido */
  tv?: number;
};

type AuthUser = {
  userId: string;
  email: string;
  role: string;
  establishmentId: string;
};

/** Cache curto: evita 1 query por pedido, mas revoga/rebaixa em segundos. */
const USER_CACHE_TTL_MS = 15_000;

/** Partilhado no processo para que logout/troca de senha o possam limpar de imediato. */
const userCache = new Map<string, { user: AuthUser; expiresAt: number }>();

/** Esquece as sessões em cache de um utilizador (logout, troca de senha, remoção). */
export function invalidateUserCache(userId: string) {
  for (const key of userCache.keys()) {
    if (key.startsWith(`${userId}:`)) userCache.delete(key);
  }
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  private readonly cache = userCache;

  constructor(private readonly prisma: PrismaService) {
    super({
      // Bearer (API) ou cookie HttpOnly do painel (com cabeçalho anti-CSRF em escritas).
      jwtFromRequest: extractToken,
      ignoreExpiration: false,
      secretOrKey: jwtSecret(),
    });
  }

  /**
   * O papel e o estabelecimento vêm sempre do banco (não do token):
   * utilizador removido ou rebaixado perde acesso sem esperar o token expirar.
   */
  async validate(payload: JwtPayload): Promise<AuthUser> {
    const now = Date.now();
    const key = `${payload.sub}:${payload.tv ?? 0}`;
    const hit = this.cache.get(key);
    if (hit && hit.expiresAt > now) return hit.user;

    const row = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, role: true, establishmentId: true, tokenVersion: true },
    });
    // Utilizador removido, ou token anterior a um logout / troca de senha.
    if (!row || row.tokenVersion !== (payload.tv ?? 0)) {
      this.cache.delete(key);
      throw new UnauthorizedException('Sessão inválida');
    }
    const user: AuthUser = {
      userId: row.id,
      email: row.email,
      role: row.role,
      establishmentId: row.establishmentId,
    };
    this.cache.set(key, { user, expiresAt: now + USER_CACHE_TTL_MS });
    if (this.cache.size > 1000) {
      for (const [k, v] of this.cache) if (v.expiresAt <= now) this.cache.delete(k);
    }
    return user;
  }
}
