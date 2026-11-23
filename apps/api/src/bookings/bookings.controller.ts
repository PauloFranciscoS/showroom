import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { TransferBookingDto } from './dto/transfer-booking.dto';

type ActorUser = { establishmentId: string; userId: string; email?: string };

@Controller('bookings')
@UseGuards(JwtAuthGuard)
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  private actor(user: ActorUser) {
    return {
      establishmentId: user.establishmentId,
      userId: user.userId,
      email: user.email,
    };
  }

  @Get()
  list(
    @CurrentUser() user: ActorUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('courtId') courtId?: string,
  ) {
    return this.bookings.list(user.establishmentId, { from, to, courtId });
  }

  @Post()
  create(@CurrentUser() user: ActorUser, @Body() dto: CreateBookingDto) {
    return this.bookings.create(user.establishmentId, dto, 'internal', this.actor(user));
  }

  @Patch(':id')
  update(
    @CurrentUser() user: ActorUser,
    @Param('id') id: string,
    @Body() dto: UpdateBookingDto,
  ) {
    return this.bookings.update(user.establishmentId, id, dto, this.actor(user));
  }

  @Delete(':id')
  cancel(@CurrentUser() user: ActorUser, @Param('id') id: string) {
    return this.bookings.cancel(user.establishmentId, id, this.actor(user));
  }

  @Post(':id/start-session')
  startSession(@CurrentUser() user: ActorUser, @Param('id') id: string) {
    return this.bookings.startSession(user.establishmentId, id, this.actor(user));
  }

  @Post(':id/pause-session')
  pauseSession(@CurrentUser() user: ActorUser, @Param('id') id: string) {
    return this.bookings.pauseSession(user.establishmentId, id, this.actor(user));
  }

  @Post(':id/resume-session')
  resumeSession(@CurrentUser() user: ActorUser, @Param('id') id: string) {
    return this.bookings.resumeSession(user.establishmentId, id, this.actor(user));
  }

  @Post(':id/no-show')
  noShow(@CurrentUser() user: ActorUser, @Param('id') id: string) {
    return this.bookings.markNoShow(user.establishmentId, id, this.actor(user));
  }

  @Post(':id/transfer')
  transfer(
    @CurrentUser() user: ActorUser,
    @Param('id') id: string,
    @Body() dto: TransferBookingDto,
  ) {
    return this.bookings.transfer(user.establishmentId, id, dto, this.actor(user));
  }
}
