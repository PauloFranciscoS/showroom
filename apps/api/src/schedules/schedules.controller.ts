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
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { SchedulesService } from './schedules.service';
import { CreateScheduleDto } from './dto/create-schedule.dto';
import { UpdateScheduleDto } from './dto/update-schedule.dto';

type ActorUser = { establishmentId: string; userId: string; email?: string };

@Controller('schedules')
@UseGuards(JwtAuthGuard)
export class SchedulesController {
  constructor(private readonly schedules: SchedulesService) {}

  private actor(user: ActorUser) {
    return {
      establishmentId: user.establishmentId,
      userId: user.userId,
      email: user.email,
    };
  }

  @Get()
  list(@CurrentUser() user: ActorUser) {
    return this.schedules.list(user.establishmentId);
  }

  @Post()
  create(@CurrentUser() user: ActorUser, @Body() dto: CreateScheduleDto) {
    return this.schedules.create(user.establishmentId, dto, this.actor(user));
  }

  @Patch(':id')
  update(
    @CurrentUser() user: ActorUser,
    @Param('id') id: string,
    @Body() dto: UpdateScheduleDto,
  ) {
    return this.schedules.update(user.establishmentId, id, dto, this.actor(user));
  }

  @Delete(':id')
  remove(@CurrentUser() user: ActorUser, @Param('id') id: string) {
    return this.schedules.remove(user.establishmentId, id, this.actor(user));
  }
}
