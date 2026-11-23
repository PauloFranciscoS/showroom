import { Body, Controller, Get, Param, Put, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import type { DisplayLayoutConfig } from '@arenasport/shared';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { LayoutService } from './layout.service';

class LayoutDto implements DisplayLayoutConfig {
  @IsBoolean() showVideo!: boolean;
  @IsBoolean() showTicker!: boolean;
  @IsBoolean() showQrCodes!: boolean;
  @IsBoolean() showSessionTimer!: boolean;
  @IsNumber() scoreRatio!: number;
  @IsNumber() videoRatio!: number;
  @IsNumber() tickerHeightPx!: number;
  @IsString() backgroundColor!: string;
  @IsString() accentColor!: string;
  @IsString() textColor!: string;
  @IsOptional() @IsString() logoUrl?: string | null;
  @IsNumber() framePaddingPx!: number;
  @IsString() fontFamily!: string;
}

class TickerItemDto {
  @IsOptional() @IsString() id?: string;
  @IsString() text!: string;
  @IsNumber() order!: number;
  @IsOptional() @IsBoolean() active?: boolean;
}

class TickerDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TickerItemDto)
  items!: TickerItemDto[];
}

@Controller('layout')
@UseGuards(JwtAuthGuard)
export class LayoutController {
  constructor(private readonly layout: LayoutService) {}

  @Get(':courtId')
  get(@CurrentUser() user: { establishmentId: string }, @Param('courtId') courtId: string) {
    return this.layout.get(user.establishmentId, courtId);
  }

  @Put(':courtId')
  update(
    @CurrentUser() user: { establishmentId: string },
    @Param('courtId') courtId: string,
    @Body() dto: LayoutDto,
  ) {
    return this.layout.update(user.establishmentId, courtId, dto);
  }

  @Get(':courtId/ticker')
  ticker(@CurrentUser() user: { establishmentId: string }, @Param('courtId') courtId: string) {
    return this.layout.listTicker(user.establishmentId, courtId);
  }

  @Put(':courtId/ticker')
  putTicker(
    @CurrentUser() user: { establishmentId: string },
    @Param('courtId') courtId: string,
    @Body() dto: TickerDto,
  ) {
    return this.layout.upsertTicker(user.establishmentId, courtId, dto.items);
  }
}
