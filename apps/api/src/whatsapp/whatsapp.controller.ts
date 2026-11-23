import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { WhatsappService } from './whatsapp.service';

class TestDto {
  @IsString()
  @MinLength(8)
  phone!: string;

  @IsOptional()
  @IsString()
  text?: string;
}

type ActorUser = { establishmentId: string; userId: string };

@Controller('whatsapp')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('owner', 'admin')
export class WhatsappController {
  constructor(private readonly wa: WhatsappService) {}

  @Get('status')
  status(@CurrentUser() user: ActorUser) {
    return this.wa.status(user.establishmentId);
  }

  @Post('session/start')
  start(@CurrentUser() user: ActorUser) {
    return this.wa.startAndQr(user.establishmentId);
  }

  @Post('session/disconnect')
  disconnect(@CurrentUser() user: ActorUser) {
    return this.wa.disconnect(user.establishmentId);
  }

  @Post('test')
  test(@CurrentUser() user: ActorUser, @Body() dto: TestDto) {
    return this.wa.sendTest(user.establishmentId, dto.phone, dto.text);
  }
}
