import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UnauthorizedException } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/guards/auth.guard';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';
import { CreateProductDto, UpdateProductDto, SetAvailabilityDto } from './dto/product.dto';
import { ProductsService } from './products.service';

@ApiTags('products')
@ApiBearerAuth()
@Controller('restaurants/:restaurantId/products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  /** The JWT guard guarantees a bearer token on every non-public route. */
  private token(req: AuthenticatedRequest): string {
    const auth = req.headers.authorization;
    if (!auth) throw new UnauthorizedException('Missing Bearer token.');
    return auth;
  }

  @Get()
  async list(@Param('restaurantId') restaurantId: string, @Query('available') available: string, @Req() req: AuthenticatedRequest) {
    const availableOnly = available === 'true';
    return this.productsService.list(restaurantId, availableOnly, this.token(req));
  }

  @Post()
  @Roles('MANAGER')
  async create(@Param('restaurantId') restaurantId: string, @Body() body: CreateProductDto, @Req() req: AuthenticatedRequest) {
    return this.productsService.create(restaurantId, body, this.token(req));
  }

  @Patch(':productId')
  @Roles('MANAGER')
  async update(@Param('restaurantId') restaurantId: string, @Param('productId') productId: string, @Body() body: UpdateProductDto, @Req() req: AuthenticatedRequest) {
    return this.productsService.update(restaurantId, productId, body, this.token(req));
  }

  @Patch(':productId/availability')
  @Roles('MANAGER')
  async setAvailability(@Param('restaurantId') restaurantId: string, @Param('productId') productId: string, @Body() body: SetAvailabilityDto, @Req() req: AuthenticatedRequest) {
    return this.productsService.setAvailability(restaurantId, productId, body.available, this.token(req));
  }

  @Delete(':productId')
  @Roles('MANAGER')
  async remove(@Param('restaurantId') restaurantId: string, @Param('productId') productId: string, @Req() req: AuthenticatedRequest) {
    return this.productsService.delete(restaurantId, productId, this.token(req));
  }
}
