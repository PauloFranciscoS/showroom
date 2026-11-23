import { IsDateString, IsEmail, IsOptional, IsString, Matches, MinLength } from 'class-validator';

export class CreateBookingDto {
  @IsString()
  courtId!: string;

  @IsDateString()
  startsAt!: string;

  @IsDateString()
  endsAt!: string;

  @IsString()
  @MinLength(2)
  customerName!: string;

  /** Telefone obrigatório (BR). Aceita formatado ou só dígitos. */
  @IsString()
  @Matches(/^[\d\s()+-]{10,20}$/, {
    message: 'Telefone inválido — use DDD + número',
  })
  customerPhone!: string;

  @IsOptional()
  @IsEmail()
  customerEmail?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  externalId?: string;
}
