import { IsDateString, IsOptional, IsString } from 'class-validator';

export class TransferBookingDto {
  @IsOptional()
  @IsString()
  courtId?: string;

  @IsDateString()
  startsAt!: string;

  @IsDateString()
  endsAt!: string;
}
