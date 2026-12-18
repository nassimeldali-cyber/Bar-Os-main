import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/guards/auth.guard';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';
import { CreateProductDto, UpdateProductDto } from './dto/product.dto';
import { ProductsService } from './products.service';

@ApiTags('products')
@ApiBearerAuth()
@Controller('restaurants/:restaurantId/products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  async list(@Param('restaurantId') restaurantId: string, @Query('available') available: string, @Req() req: AuthenticatedRequest) {
    const availableOnly = available === 'true';
    return this.productsService.list(restaurantId, availableOnly, req.headers.authorization);
  }

  @Post()
  @Roles('MANAGER')
  async create(@Param('restaurantId') restaurantId: string, @Body() body: CreateProductDto, @Req() req: AuthenticatedRequest) {
    return this.productsService.create(restaurantId, body, req.headers.authorization);
  }

  @Patch(':productId')
  @Roles('MANAGER')
  async update(@Param('restaurantId') restaurantId: string, @Param('productId') productId: string, @Body() body: UpdateProductDto, @Req() req: AuthenticatedRequest) {
    return this.productsService.update(restaurantId, productId, body, req.headers.authorization);
  }

  @Patch(':productId/availability')
  @Roles('MANAGER')
  async setAvailability(@Param('restaurantId') restaurantId: string, @Param('productId') productId: string, @Body() body: { available: boolean }, @Req() req: AuthenticatedRequest) {
    return this.productsService.setAvailability(restaurantId, productId, body.available, req.headers.authorization);
  }

  @Delete(':productId')
  @Roles('MANAGER')
  async remove(@Param('restaurantId') restaurantId: string, @Param('productId') productId: string, @Req() req: AuthenticatedRequest) {
    return this.productsService.delete(restaurantId, productId, req.headers.authorization);
  }
}
