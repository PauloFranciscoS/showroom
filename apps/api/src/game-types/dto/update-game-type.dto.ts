import { IsObject, IsOptional, IsString, MinLength } from 'class-validator';
import type { GameTypeRules } from '@arenasport/shared';

export class UpdateGameTypeDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  slug?: string;

  @IsOptional()
  @IsObject()
  rules?: GameTypeRules;
}
