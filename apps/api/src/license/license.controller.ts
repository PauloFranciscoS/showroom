import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { IsString, MinLength } from 'class-validator';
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
}
