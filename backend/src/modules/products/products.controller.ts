import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../../database/supabase.service';
import { CacheService } from '../../cache/cache.service';
import { Roles } from '../../common/guards/auth.guard';
import { unwrap } from '../../common/supabase.helpers';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';

@ApiTags('products')
@ApiBearerAuth()
@Controller('restaurants/:restaurantId/products')
export class ProductsController {
  constructor(private readonly supabase: SupabaseService, private readonly cache: CacheService) {}

  @Get()
  async list(@Param('restaurantId') restaurantId: string, @Query('available') available: string, @Req() req: AuthenticatedRequest) {
    const availableOnly = available === 'true';
    const cacheKey = this.cache.productsKey(restaurantId, availableOnly);
    const cached = await this.cache.get<any[]>(cacheKey);
    if (cached) return cached;

    const sb = this.supabase.userClient(req.headers.authorization);
    let q = sb.from('products').select('*').eq('restaurant_id', restaurantId).order('display_order');
    if (availableOnly) q = q.eq('available', true);
    const data = unwrap(await q);
    await this.cache.set(cacheKey, data, 300); // 5 minutes cache
    return data;
  }

  @Post()
  @Roles('MANAGER')
  async create(@Param('restaurantId') restaurantId: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    const { id, restaurant_id, created_at, updated_at, ...safe } = body ?? {};
    void id; void restaurant_id; void created_at; void updated_at;
    const data = unwrap(await sb.from('products').insert({ restaurant_id: restaurantId, ...safe }).select().single());
    await this.cache.del(this.cache.menuKey(restaurantId));
    await this.cache.del(this.cache.productsKey(restaurantId, false));
    await this.cache.del(this.cache.productsKey(restaurantId, true));
    return data;
  }

  @Patch(':productId')
  @Roles('MANAGER')
  async update(@Param('restaurantId') restaurantId: string, @Param('productId') productId: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    const { id, restaurant_id, created_at, ...safe } = body ?? {};
    void id; void restaurant_id; void created_at;
    const data = unwrap(
      await sb.from('products').update({ ...safe, updated_at: new Date().toISOString() }).eq('id', productId).eq('restaurant_id', restaurantId).select().single(),
      'Product not found',
    );
    await this.cache.del(this.cache.menuKey(restaurantId));
    await this.cache.del(this.cache.productsKey(restaurantId, false));
    await this.cache.del(this.cache.productsKey(restaurantId, true));
    return data;
  }

  @Patch(':productId/availability')
  @Roles('MANAGER')
  async setAvailability(@Param('restaurantId') restaurantId: string, @Param('productId') productId: string, @Body() body: { available: boolean }, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    const data = unwrap(
      await sb.from('products').update({ available: Boolean(body?.available), updated_at: new Date().toISOString() }).eq('id', productId).eq('restaurant_id', restaurantId).select().single(),
      'Product not found',
    );
    await this.cache.del(this.cache.menuKey(restaurantId));
    await this.cache.del(this.cache.productsKey(restaurantId, false));
    await this.cache.del(this.cache.productsKey(restaurantId, true));
    return data;
  }

  @Delete(':productId')
  @Roles('MANAGER')
  async remove(@Param('restaurantId') restaurantId: string, @Param('productId') productId: string, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    unwrap(await sb.from('products').delete().eq('id', productId).eq('restaurant_id', restaurantId).select('id').single(), 'Product not found');
    await this.cache.del(this.cache.menuKey(restaurantId));
    await this.cache.del(this.cache.productsKey(restaurantId, false));
    await this.cache.del(this.cache.productsKey(restaurantId, true));
    return { deleted: true };
  }
}
