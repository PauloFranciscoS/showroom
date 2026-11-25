import { Body, Controller, Get, Headers, Post, UseGuards } from '@nestjs/common';
import { IsInt, IsOptional, IsString, Min, MinLength, ValidateIf } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { LicenseService } from './license.service';

class ActivateLicenseDto {
  @IsString()
  @MinLength(8)
  key!: string;
}

class LicenseWebhookDto {
  @IsString()
  @MinLength(1)
  event!: string;

  @IsString()
  @MinLength(8)
  licenseKey!: string;

  @IsString()
  @MinLength(1)
  status!: string;

  @IsOptional()
  @IsString()
  plan?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxUnits?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxDevicesPerUnit?: number;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  expiresAt?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  licensedTo?: string | null;
}

type ActorUser = { establishmentId: string };

@Controller('license')
export class LicenseController {
  constructor(private readonly license: LicenseService) {}

  /** Corte imediato da central. Sem sessão do painel: a autenticação é o HMAC. */
  @Post('webhook')
  webhook(
    @Body() dto: LicenseWebhookDto,
    @Headers('x-license-timestamp') timestamp?: string,
    @Headers('x-license-signature') signature?: string,
  ) {
    return this.license.applyWebhook(dto, timestamp, signature);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  get(@CurrentUser() user: ActorUser) {
    return this.license.getLicense(user.establishmentId);
  }

  /** Ativa uma chave de licença (dono/admin). Valida a assinatura e aplica plano/limites/validade. */
  @Post('activate')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('owner', 'admin')
  activate(@CurrentUser() user: ActorUser, @Body() dto: ActivateLicenseDto) {
    return this.license.activate(user.establishmentId, dto.key);
  }
}
