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
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { UnitsService } from './units.service';
import { CreateUnitDto } from './dto/create-unit.dto';
import { UpdateUnitDto } from './dto/update-unit.dto';

type ActorUser = { establishmentId: string; userId: string; email?: string };

@Controller('units')
@UseGuards(JwtAuthGuard)
export class UnitsController {
  constructor(private readonly units: UnitsService) {}

  private actor(user: ActorUser) {
    return {
      establishmentId: user.establishmentId,
      userId: user.userId,
      email: user.email,
    };
  }

  @Get()
  list(@CurrentUser() user: ActorUser) {
    return this.units.list(user.establishmentId);
  }

  @Get(':id')
  get(@CurrentUser() user: ActorUser, @Param('id') id: string) {
    return this.units.get(user.establishmentId, id);
  }

  @Post()
  create(@CurrentUser() user: ActorUser, @Body() dto: CreateUnitDto) {
    return this.units.create(user.establishmentId, dto, this.actor(user));
  }

  @Patch(':id')
  update(
    @CurrentUser() user: ActorUser,
    @Param('id') id: string,
    @Body() dto: UpdateUnitDto,
  ) {
    return this.units.update(user.establishmentId, id, dto, this.actor(user));
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  remove(@CurrentUser() user: ActorUser, @Param('id') id: string) {
    return this.units.remove(user.establishmentId, id, this.actor(user));
  }
}
