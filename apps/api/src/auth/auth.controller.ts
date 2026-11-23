import { Body, Controller, Get, HttpCode, Ip, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { clearSessionCookie, extractToken, setSessionCookie } from './session-cookie';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './jwt-auth.guard';
import { CurrentUser } from './current-user.decorator';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Força bruta: 5 tentativas/min por IP (+ bloqueio progressivo por e-mail no serviço). */
  @Throttle({ default: { limit: Number(process.env.LOGIN_THROTTLE_LIMIT) || 5, ttl: 60_000 } })
  @Post('login')
  async login(@Body() dto: LoginDto, @Ip() ip: string, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(dto, ip);
    // Painel: sessão em cookie HttpOnly. O accessToken continua no corpo para clientes de API.
    setSessionCookie(res, result.accessToken);
    return result;
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.revokeSessions(extractToken(req));
    clearSessionCookie(res);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@CurrentUser() user: { userId: string }) {
    return this.auth.me(user.userId);
  }
}
