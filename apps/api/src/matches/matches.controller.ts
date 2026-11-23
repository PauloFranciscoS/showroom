import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { IsOptional, IsString } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { MatchesService } from './matches.service';

class StartMatchDto {
  @IsOptional()
  @IsString()
  gameTypeId?: string;

  @IsOptional()
  @IsString()
  sideALabel?: string;

  @IsOptional()
  @IsString()
  sideBLabel?: string;

  @IsOptional()
  @IsString()
  sessionId?: string;
}

@Controller('matches')
@UseGuards(JwtAuthGuard)
export class MatchesController {
  constructor(private readonly matches: MatchesService) {}

  @Post(':courtId/start')
  start(
    @CurrentUser() user: { establishmentId: string },
    @Param('courtId') courtId: string,
    @Body() dto: StartMatchDto,
  ) {
    return this.matches.startMatch(user.establishmentId, courtId, dto);
  }

  @Post(':courtId/finish')
  finish(@CurrentUser() user: { establishmentId: string }, @Param('courtId') courtId: string) {
    return this.matches.finishMatch(user.establishmentId, courtId);
  }

  @Post(':courtId/reset')
  reset(@CurrentUser() user: { establishmentId: string }, @Param('courtId') courtId: string) {
    return this.matches.resetMatch(courtId);
  }
}
