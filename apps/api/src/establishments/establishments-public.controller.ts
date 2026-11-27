import { Controller, Get } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { EstablishmentsService } from './establishments.service';

/**
 * Rotas públicas (sem JWT) do estabelecimento.
 * Só expõe o mínimo para a marca da tela de login: nome e logo.
 */
@Controller('establishments/public')
export class EstablishmentsPublicController {
  constructor(private readonly service: EstablishmentsService) {}

  @Get('info')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  info() {
    return this.service.getPublicInfo();
  }
}
