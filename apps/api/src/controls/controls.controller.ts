import { Body, Controller, Get, Headers, Param, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsInt, IsOptional, IsString, Length, Matches, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';
import { ControlsService } from './controls.service';

class ScoreDto {
  @IsIn(['plus', 'minus'])
  action!: 'plus' | 'minus';

  @IsOptional()
  @IsString()
  @Length(1, 128)
  idempotencyKey?: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  claimEpoch!: number;

  /** Chave de posse devolvida no claim/handoff — prova que este aparelho é o titular. */
  @IsString()
  @Length(16, 64)
  claimKey!: string;
}

class ClaimDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsString()
  @Matches(/^#[0-9a-fA-F]{6}$/)
  color!: string;
}

class ResetDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  claimEpoch!: number;

  /** Chave de posse devolvida no claim/handoff — prova que este aparelho é o titular. */
  @IsString()
  @Length(16, 64)
  claimKey!: string;
}

class TransferDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  claimEpoch!: number;

  /** Chave de posse devolvida no claim/handoff — prova que este aparelho é o titular. */
  @IsString()
  @Length(16, 64)
  claimKey!: string;
}

@Controller('controls')
export class ControlsController {
  constructor(private readonly controls: ControlsService) {}

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get(':token')
  get(@Param('token') token: string, @Query('claim') claim?: string) {
    return this.controls.getControlView(token, typeof claim === 'string' ? claim.slice(0, 64) : undefined);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post(':token/claim')
  claim(@Param('token') token: string, @Body() dto: ClaimDto) {
    return this.controls.claimIdentity(token, dto.name, dto.color);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post(':token/approve-transfer')
  approve(@Param('token') token: string, @Body() dto: TransferDto) {
    return this.controls.approveTransfer(token, dto.claimEpoch, dto.claimKey);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post(':token/deny-transfer')
  deny(@Param('token') token: string, @Body() dto: TransferDto) {
    return this.controls.denyTransfer(token, dto.claimEpoch, dto.claimKey);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post(':token/disconnect')
  disconnect(@Param('token') token: string, @Body() dto: TransferDto) {
    return this.controls.disconnect(token, dto.claimEpoch, dto.claimKey);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post(':token/score')
  score(
    @Param('token') token: string,
    @Body() dto: ScoreDto,
    @Headers('idempotency-key') idemHeader?: string,
  ) {
    return this.controls.score(
      token,
      dto.action,
      dto.idempotencyKey || idemHeader,
      dto.claimEpoch,
      dto.claimKey,
    );
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post(':token/reset')
  reset(@Param('token') token: string, @Body() dto: ResetDto) {
    return this.controls.resetIntent(token, dto.claimEpoch, dto.claimKey);
  }
}
