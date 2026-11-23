import { IsObject, IsString, MinLength } from 'class-validator';
import type { GameTypeRules } from '@arenasport/shared';

export class CreateGameTypeDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsString()
  @MinLength(2)
  slug!: string;

  @IsObject()
  rules!: GameTypeRules;
}
