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
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { CourtsService } from './courts.service';
import { CreateCourtDto } from './dto/create-court.dto';
import { UpdateCourtDto } from './dto/update-court.dto';

type ActorUser = { establishmentId: string; userId: string; email?: string };

@Controller('courts')
@UseGuards(JwtAuthGuard)
export class CourtsController {
  constructor(private readonly courts: CourtsService) {}

  private actor(user: ActorUser) {
    return {
      establishmentId: user.establishmentId,
      userId: user.userId,
      email: user.email,
    };
  }

  @Get()
  list(@CurrentUser() user: ActorUser) {
    return this.courts.list(user.establishmentId);
  }

  @Get('pulse')
  pulse(@CurrentUser() user: ActorUser) {
    return this.courts.pulse(user.establishmentId);
  }

  @Get(':id')
  get(
    @CurrentUser() user: ActorUser,
    @Param('id') id: string,
    @Query('view') view?: string,
  ) {
    if (view === 'live') {
      return this.courts.getLive(user.establishmentId, id);
    }
    return this.courts.get(user.establishmentId, id);
  }

  @Post()
  create(@CurrentUser() user: ActorUser, @Body() dto: CreateCourtDto) {
    return this.courts.create(user.establishmentId, dto, this.actor(user));
  }

  @Patch(':id')
  update(
    @CurrentUser() user: ActorUser,
    @Param('id') id: string,
    @Body() dto: UpdateCourtDto,
  ) {
    return this.courts.update(user.establishmentId, id, dto, this.actor(user));
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  remove(@CurrentUser() user: ActorUser, @Param('id') id: string) {
    return this.courts.remove(user.establishmentId, id, this.actor(user));
  }
}
