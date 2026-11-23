import { invalidateUserCache } from './jwt.strategy';
import { HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { LoginAttempts } from './login-attempts';
import { normalizeLogoUrl } from '../media/logo-url.util';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';

/** Hash bcrypt de uma senha aleatória — usado quando o e-mail não existe. */
const DUMMY_HASH = bcrypt.hashSync(randomBytes(16).toString('hex'), 10);

@Injectable()
export class AuthService {
  private readonly attempts = new LoginAttempts();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(dto: LoginDto, ip = 'unknown') {
    const email = dto.email.toLowerCase();
    // Chave e-mail+IP: trava força bruta sem permitir que terceiros bloqueiem a conta de outra pessoa.
    const key = `${email}|${ip}`;
    const lockedMs = this.attempts.lockedFor(key);
    if (lockedMs > 0) {
      throw new HttpException(
        `Muitas tentativas. Tente novamente em ${Math.ceil(lockedMs / 60_000)} min.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { establishment: true },
    });
    // Compara sempre (hash fictício) para não revelar por tempo se o e-mail existe.
    const ok = await bcrypt.compare(dto.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) {
      this.attempts.recordFailure(key);
      throw new UnauthorizedException('Credenciais inválidas');
    }
    this.attempts.recordSuccess(key);

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      establishmentId: user.establishmentId,
      tv: user.tokenVersion,
    };

    // Refresh token removido: nunca era consumido pelo admin e só aumentava a exposição.
    const accessToken = await this.jwt.signAsync(payload);

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        establishment: {
          id: user.establishment.id,
          name: user.establishment.name,
          slug: user.establishment.slug,
          logoUrl: normalizeLogoUrl(user.establishment.logoUrl, user.establishment.slug),
        },
      },
    };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { establishment: true },
    });
    if (!user) throw new UnauthorizedException();
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      establishment: {
        id: user.establishment.id,
        name: user.establishment.name,
        slug: user.establishment.slug,
        logoUrl: normalizeLogoUrl(user.establishment.logoUrl, user.establishment.slug),
      },
    };
  }

  /** Logout: invalida todos os tokens já emitidos para este utilizador. */
  async revokeSessions(token: string | null) {
    if (!token) return;
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token);
      await this.prisma.user.update({ where: { id: payload.sub }, data: { tokenVersion: { increment: 1 } } });
      invalidateUserCache(payload.sub);
    } catch {
      // token inválido/expirado: não há sessão a revogar
    }
  }
}
