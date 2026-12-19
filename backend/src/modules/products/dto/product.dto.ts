import { IsString, IsNumber, IsBoolean, IsOptional, Min, Max } from 'class-validator';

export class SetAvailabilityDto {
  @IsBoolean()
  available: boolean;
}

export class CreateProductDto {
  @IsString()
  name: string;

  @IsString()
  description: string;

  @IsNumber()
  @Min(0)
  price: number;

  @IsString()
  category_id: string;

  @IsOptional()
  @IsString()
  image_url?: string;

  @IsNumber()
  @Min(0)
  display_order: number;

  @IsOptional()
  @IsBoolean()
  available?: boolean;
}

export class UpdateProductDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;

  @IsOptional()
  @IsString()
  category_id?: string;

  @IsOptional()
  @IsString()
  image_url?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  display_order?: number;

  @IsOptional()
  @IsBoolean()
  available?: boolean;
}
