import { IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { CourtStatus } from '@prisma/client';

export class UpdateCourtDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsString()
  defaultGameTypeId?: string | null;

  @IsOptional()
  @IsEnum(CourtStatus)
  status?: CourtStatus;

  @IsOptional()
  @IsString()
  mediaAssetId?: string | null;
}
