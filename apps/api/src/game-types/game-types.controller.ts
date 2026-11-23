import { Throttle } from '@nestjs/throttler';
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
import { GameTypesService } from './game-types.service';
import { CreateGameTypeDto } from './dto/create-game-type.dto';
import { UpdateGameTypeDto } from './dto/update-game-type.dto';
import { SuggestRulesDto } from './dto/suggest-rules.dto';

@Controller('game-types')
@UseGuards(JwtAuthGuard)
export class GameTypesController {
  constructor(private readonly service: GameTypesService) {}

  @Get()
  list(@CurrentUser() user: { establishmentId: string }) {
    return this.service.list(user.establishmentId);
  }

  /** Chama um LLM pago: só administradores e com limite por minuto. */
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('suggest-rules')
  suggest(@Body() dto: SuggestRulesDto) {
    return this.service.suggestRules(dto.name, dto.notes);
  }

  @Post('presets')
  presets(@CurrentUser() user: { establishmentId: string }) {
    return this.service.ensurePresets(user.establishmentId);
  }

  @Post()
  create(
    @CurrentUser() user: { establishmentId: string; userId: string; email?: string },
    @Body() dto: CreateGameTypeDto,
  ) {
    return this.service.create(user.establishmentId, dto, {
      establishmentId: user.establishmentId,
      userId: user.userId,
      email: user.email,
    });
  }

  @Patch(':id')
  update(
    @CurrentUser() user: { establishmentId: string; userId: string; email?: string },
    @Param('id') id: string,
    @Body() dto: UpdateGameTypeDto,
  ) {
    return this.service.update(user.establishmentId, id, dto, {
      establishmentId: user.establishmentId,
      userId: user.userId,
      email: user.email,
    });
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  remove(
    @CurrentUser() user: { establishmentId: string; userId: string; email?: string },
    @Param('id') id: string,
  ) {
    return this.service.remove(user.establishmentId, id, {
      establishmentId: user.establishmentId,
      userId: user.userId,
      email: user.email,
    });
  }
}
