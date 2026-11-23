import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { SessionsService } from './sessions.service';

class StartSessionDto {
  @IsInt()
  @Min(1)
  @Max(480)
  durationMin!: number;

  @IsOptional()
  @IsString()
  gameTypeId?: string;

  @IsOptional()
  @IsString()
  sideALabel?: string;

  @IsOptional()
  @IsString()
  sideBLabel?: string;
}

type ActorUser = { establishmentId: string; userId: string; email?: string };

@Controller('sessions')
@UseGuards(JwtAuthGuard)
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  private actor(user: ActorUser) {
    return {
      establishmentId: user.establishmentId,
      userId: user.userId,
      email: user.email,
    };
  }

  @Post(':courtId/start')
  start(
    @CurrentUser() user: ActorUser,
    @Param('courtId') courtId: string,
    @Body() dto: StartSessionDto,
  ) {
    return this.sessions.start(user.establishmentId, courtId, dto.durationMin, {
      ...dto,
      actor: this.actor(user),
    });
  }

  @Post(':courtId/pause')
  pause(@CurrentUser() user: ActorUser, @Param('courtId') courtId: string) {
    return this.sessions.pause(user.establishmentId, courtId, this.actor(user));
  }

  @Post(':courtId/resume')
  resume(@CurrentUser() user: ActorUser, @Param('courtId') courtId: string) {
    return this.sessions.resume(user.establishmentId, courtId, this.actor(user));
  }

  @Post(':courtId/end')
  end(@CurrentUser() user: ActorUser, @Param('courtId') courtId: string) {
    return this.sessions.end(user.establishmentId, courtId, this.actor(user));
  }
}
