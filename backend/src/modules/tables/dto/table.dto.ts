import { IsNotEmpty, IsString, IsOptional, IsNumber, IsBoolean, Min, Max, MinLength, MaxLength } from 'class-validator';

export class CreateTableDto {
  @IsNotEmpty()
  @IsString()
  @MinLength(1)
  @MaxLength(10)
  table_number!: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  zone?: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(20)
  capacity?: number;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpdateTableDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(10)
  table_number?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  zone?: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(20)
  capacity?: number;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
