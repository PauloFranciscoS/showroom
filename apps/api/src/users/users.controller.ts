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
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

type ActorUser = { establishmentId: string; userId: string; email?: string };

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('owner', 'admin')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  private actor(user: ActorUser) {
    return {
      establishmentId: user.establishmentId,
      userId: user.userId,
      email: user.email,
    };
  }

  @Get()
  list(@CurrentUser() user: ActorUser) {
    return this.users.list(user.establishmentId);
  }

  @Post()
  create(@CurrentUser() user: ActorUser, @Body() dto: CreateUserDto) {
    return this.users.create(user.establishmentId, dto, this.actor(user));
  }

  @Patch(':id')
  update(
    @CurrentUser() user: ActorUser,
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.users.update(user.establishmentId, id, dto, this.actor(user));
  }

  @Delete(':id')
  remove(@CurrentUser() user: ActorUser, @Param('id') id: string) {
    return this.users.remove(user.establishmentId, id, user.userId, this.actor(user));
  }
}
