import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { IsArray, IsBoolean, IsOptional, IsString, Length, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { DisplaysService } from './displays.service';

class CreateDisplayDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsOptional()
  @IsString()
  unitId?: string | null;

  @IsOptional()
  @IsBoolean()
  withAudio?: boolean;
}

class UpdateDisplayDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsString()
  message?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  playlist?: string[];

  @IsOptional()
  @IsString()
  playlistId?: string | null;

  @IsOptional()
  @IsString()
  unitId?: string | null;

  @IsOptional()
  @IsBoolean()
  withAudio?: boolean;
}

class PairDto {
  @IsString()
  @Length(4, 8)
  code!: string;
}

class TokenDto {
  @IsString()
  deviceToken!: string;
}

class DeleteDisplayDto {
  @IsOptional()
  @IsString()
  adminPassword?: string;
}

type ActorUser = { establishmentId: string; userId: string; email?: string };

@Controller('displays')
export class DisplaysController {
  constructor(private readonly displays: DisplaysService) {}

  private actor(user: ActorUser) {
    return {
      establishmentId: user.establishmentId,
      userId: user.userId,
      email: user.email,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Get()
  list(@CurrentUser() user: ActorUser) {
    return this.displays.list(user.establishmentId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('status')
  status(@CurrentUser() user: ActorUser) {
    return this.displays.statusSummary(user.establishmentId);
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  create(@CurrentUser() user: ActorUser, @Body() dto: CreateDisplayDto) {
    return this.displays.create(
      user.establishmentId,
      { name: dto.name, unitId: dto.unitId },
      this.actor(user),
    );
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id')
  update(
    @CurrentUser() user: ActorUser,
    @Param('id') id: string,
    @Body() dto: UpdateDisplayDto,
  ) {
    return this.displays.update(user.establishmentId, id, dto, this.actor(user));
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('owner', 'admin')
  @Delete(':id')
  remove(
    @CurrentUser() user: ActorUser,
    @Param('id') id: string,
    @Body() dto: DeleteDisplayDto,
  ) {
    return this.displays.remove(
      user.establishmentId,
      id,
      dto?.adminPassword,
      this.actor(user),
    );
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/pair')
  pair(
    @CurrentUser() user: ActorUser,
    @Param('id') id: string,
    @Body() dto: PairDto,
  ) {
    return this.displays.pair(user.establishmentId, id, dto.code, this.actor(user));
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/unpair')
  unpair(@CurrentUser() user: ActorUser, @Param('id') id: string) {
    return this.displays.unpair(user.establishmentId, id, this.actor(user));
  }

  @Post('auth')
  auth(@Body() dto: TokenDto) {
    return this.displays.authByToken(dto.deviceToken);
  }

  @Post('heartbeat')
  heartbeat(@Body() dto: TokenDto) {
    return this.displays.heartbeat(dto.deviceToken);
  }
}
