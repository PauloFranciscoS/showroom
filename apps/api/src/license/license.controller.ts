import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { LicenseService } from './license.service';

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

  @Patch()
  @UseGuards(RolesGuard)
  @Roles('owner')
  update(@CurrentUser() user: ActorUser, @Body() dto: UpdateLicenseDto) {
    return this.license.updateLimits(user.establishmentId, dto);
  }
}
