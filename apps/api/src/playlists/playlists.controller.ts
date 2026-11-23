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
import { PlaylistsService } from './playlists.service';
import { CreatePlaylistDto, UpdatePlaylistDto } from './dto/playlist.dto';

type ActorUser = { establishmentId: string; userId: string; email?: string };

@Controller('playlists')
@UseGuards(JwtAuthGuard)
export class PlaylistsController {
  constructor(private readonly playlists: PlaylistsService) {}

  private actor(user: ActorUser) {
    return {
      establishmentId: user.establishmentId,
      userId: user.userId,
      email: user.email,
    };
  }

  @Get()
  list(@CurrentUser() user: ActorUser) {
    return this.playlists.list(user.establishmentId);
  }

  @Get(':id')
  get(@CurrentUser() user: ActorUser, @Param('id') id: string) {
    return this.playlists.get(user.establishmentId, id);
  }

  @Post()
  create(@CurrentUser() user: ActorUser, @Body() dto: CreatePlaylistDto) {
    return this.playlists.create(user.establishmentId, dto, this.actor(user));
  }

  @Patch(':id')
  update(
    @CurrentUser() user: ActorUser,
    @Param('id') id: string,
    @Body() dto: UpdatePlaylistDto,
  ) {
    return this.playlists.update(user.establishmentId, id, dto, this.actor(user));
  }

  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  @Post(':id/set-default')
  setDefault(@CurrentUser() user: ActorUser, @Param('id') id: string) {
    return this.playlists.setAsDefault(user.establishmentId, id, this.actor(user));
  }

  @Delete(':id')
  remove(@CurrentUser() user: ActorUser, @Param('id') id: string) {
    return this.playlists.remove(user.establishmentId, id, this.actor(user));
  }
}
