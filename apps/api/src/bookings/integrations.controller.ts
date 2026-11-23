import {
  Body,
  Controller,
  Headers,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { BookingsService } from './bookings.service';
import { IntegrationBookingDto } from './dto/integration-booking.dto';

@Controller('integrations')
export class IntegrationsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post('bookings')
  async upsertBooking(
    @Headers('x-api-key') apiKey: string | undefined,
    @Body() dto: IntegrationBookingDto,
  ) {
    if (!apiKey?.trim()) throw new UnauthorizedException('X-Api-Key obrigatório');
    const est = await this.bookings.findEstablishmentByApiKey(apiKey.trim());
    if (!est) throw new UnauthorizedException('API key inválida');
    return this.bookings.upsertByExternal(est.id, {
      ...dto,
      externalId: dto.externalId.trim(),
    });
  }
}
