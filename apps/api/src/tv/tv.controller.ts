import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsString, Length } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { TvService } from './tv.service';

class PairDto {
  @IsString()
  @Length(4, 8)
  code!: string;
}

class TokenDto {
  @IsString()
  @Length(16, 128)
  deviceToken!: string;
}

@Controller('tv')
export class TvController {
  constructor(private readonly tv: TvService) {}

  /** Público (a TV ainda não tem token) — limitado por IP. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('pairing-code')
  createCode() {
    return this.tv.createPairingCode();
  }

  @UseGuards(JwtAuthGuard)
  @Post('pair/:courtId')
  pair(
    @CurrentUser() user: { establishmentId: string },
    @Param('courtId') courtId: string,
    @Body() dto: PairDto,
  ) {
    return this.tv.pairCourt(user.establishmentId, courtId, dto.code);
  }

  @UseGuards(JwtAuthGuard)
  @Post('unpair/:courtId')
  unpair(@CurrentUser() user: { establishmentId: string }, @Param('courtId') courtId: string) {
    return this.tv.unpair(user.establishmentId, courtId);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('auth')
  auth(@Body() dto: TokenDto) {
    return this.tv.authByToken(dto.deviceToken);
  }

  @Post('heartbeat')
  heartbeat(@Body() dto: TokenDto) {
    return this.tv.heartbeat(dto.deviceToken);
  }

  @UseGuards(JwtAuthGuard)
  @Get('status')
  status(@CurrentUser() user: { establishmentId: string }) {
    return this.tv.listStatus(user.establishmentId);
  }
}
