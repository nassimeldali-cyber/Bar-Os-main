import { IsString, IsOptional, IsIn } from 'class-validator';

export class UpdateOrderStatusDto {
  @IsString()
  @IsIn(['NEW', 'ACCEPTED', 'TRANSMITTED_TO_POS', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'])
  status: string;
}
