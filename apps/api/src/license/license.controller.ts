import { Body, Controller, Get, Patch, Post, UseGuards } from '@nestjs/common';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import type { LicenseStatus } from '@arenasport/shared';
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

const LICENSE_STATUSES: LicenseStatus[] = ['active', 'trial', 'blocked', 'expired', 'invalid'];

class UpdateLicenseDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  plan?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  maxUnits?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  maxDevicesPerUnit?: number;

  @IsOptional()
  @IsIn(LICENSE_STATUSES)
  status?: LicenseStatus;

  /** ISO 8601, ou null para limpar. */
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @Matches(/^\d{4}-\d{2}-\d{2}(T.*)?$/, { message: 'expiresAt deve ser uma data ISO' })
  expiresAt?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  licensedTo?: string | null;
}

type ActorUser = { establishmentId: string };

@Controller('license')
@UseGuards(JwtAuthGuard)
export class LicenseController {
  constructor(private readonly license: LicenseService) {}

  @Get()
  get(@CurrentUser() user: ActorUser) {
    return this.license.getLicense(user.establishmentId);
  }

  /** Ativa uma chave de licença (dono/admin). Valida a assinatura e aplica plano/limites/validade. */
  @Post('activate')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  activate(@CurrentUser() user: ActorUser, @Body() dto: ActivateLicenseDto) {
    return this.license.activate(user.establishmentId, dto.key);
  }

  @Patch()
  @UseGuards(RolesGuard)
  @Roles('owner')
  update(@CurrentUser() user: ActorUser, @Body() dto: UpdateLicenseDto) {
    return this.license.updateLimits(user.establishmentId, dto);
  }
}
