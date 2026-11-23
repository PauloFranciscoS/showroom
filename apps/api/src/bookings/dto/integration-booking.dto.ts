import { IsString, MinLength } from 'class-validator';
import { CreateBookingDto } from './create-booking.dto';

export class IntegrationBookingDto extends CreateBookingDto {
  @IsString()
  @MinLength(1)
  externalId!: string;
}
