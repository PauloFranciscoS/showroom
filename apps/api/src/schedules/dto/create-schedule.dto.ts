import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export class CreateScheduleDto {
  @IsString()
  unitId!: string;

  @IsString()
  playlistId!: string;

  @IsString()
  @MinLength(2)
  name!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1439)
  startMinute?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  endMinute?: number | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  weekdays?: number[];

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @Matches(DATE_ONLY, { message: 'startsOn deve ser uma data no formato YYYY-MM-DD' })
  startsOn?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @Matches(DATE_ONLY, { message: 'endsOn deve ser uma data no formato YYYY-MM-DD' })
  endsOn?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  priority?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
