import { IsOptional, IsString, MinLength } from 'class-validator';

export class SuggestRulesDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
