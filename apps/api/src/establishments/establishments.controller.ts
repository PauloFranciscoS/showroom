import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { EstablishmentsService } from './establishments.service';
import { UpdateEstablishmentDto } from './dto/update-establishment.dto';
import { MediaService } from '../media/media.service';
import { LOGO_MAX_BYTES } from '../media/logo-upload.util';

type ActorUser = { establishmentId: string; userId: string; email?: string };

@Controller('establishments')
@UseGuards(JwtAuthGuard)
export class EstablishmentsController {
  constructor(
    private readonly service: EstablishmentsService,
    private readonly media: MediaService,
  ) {}

  private actor(user: ActorUser) {
    return {
      establishmentId: user.establishmentId,
      userId: user.userId,
      email: user.email,
    };
  }

  @Get('me')
  me(@CurrentUser() user: ActorUser) {
    return this.service.getMine(user.establishmentId);
  }

  @Patch('me')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  update(@CurrentUser() user: ActorUser, @Body() dto: UpdateEstablishmentDto) {
    return this.service.updateMine(user.establishmentId, dto, this.actor(user));
  }

  @Post('me/logo')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: LOGO_MAX_BYTES + 64 * 1024 },
    }),
  )
  async uploadLogo(
    @CurrentUser() user: ActorUser,
    @UploadedFile() file: { originalname: string; mimetype: string; buffer: Buffer },
  ) {
    const logoUrl = await this.media.uploadLogo(user.establishmentId, file);
    return this.service.setLogoUrl(user.establishmentId, logoUrl, this.actor(user));
  }

  @Post('me/rotate-api-key')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  rotateApiKey(@CurrentUser() user: ActorUser) {
    return this.service.rotateApiKey(user.establishmentId, this.actor(user));
  }
}
