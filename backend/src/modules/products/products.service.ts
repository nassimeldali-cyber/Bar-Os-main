import { Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../../database/supabase.service';
import { ICacheProvider } from '../../cache/cache-provider.interface';
import { unwrap } from '../../common/supabase.helpers';
import { CreateProductDto, UpdateProductDto } from './dto/product.dto';

/**
 * ProductsService - Business logic for product management
 * Single Responsibility: Handle product CRUD operations and caching
 * Dependency Inversion: Depends on ICacheProvider abstraction
 */
@Injectable()
export class ProductsService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly cache: ICacheProvider,
  ) {}

  /**
   * Get all products for a restaurant
   */
  async list(restaurantId: string, availableOnly: boolean, token: string) {
    const cacheKey = this.buildProductsKey(restaurantId, availableOnly);
    const cached = await this.cache.get<any[]>(cacheKey);
    if (cached) return cached;

    const sb = this.supabase.userClient(token);
    let q = sb.from('products').select('*').eq('restaurant_id', restaurantId).order('display_order');
    if (availableOnly) q = q.eq('available', true);
    const data = unwrap(await q);
    await this.cache.set(cacheKey, data, 300); // 5 minutes cache
    return data;
  }

  /**
   * Create a new product
   */
  async create(restaurantId: string, dto: CreateProductDto, token: string) {
    const sb = this.supabase.userClient(token);
    const { name, description, price, category_id, image_url, display_order, available } = dto;
    const data = unwrap(
      await sb
        .from('products')
        .insert({ restaurant_id: restaurantId, name, description, price, category_id, image_url, display_order, available: available ?? true })
        .select()
        .single(),
    );
    await this.invalidateCache(restaurantId);
    return data;
  }

  /**
   * Update an existing product
   */
  async update(restaurantId: string, productId: string, dto: UpdateProductDto, token: string) {
    const sb = this.supabase.userClient(token);
    const { name, description, price, category_id, image_url, display_order, available } = dto;
    const data = unwrap(
      await sb
        .from('products')
        .update({ name, description, price, category_id, image_url, display_order, available, updated_at: new Date().toISOString() })
        .eq('id', productId)
        .eq('restaurant_id', restaurantId)
        .select()
        .single(),
      'Product not found',
    );
    await this.invalidateCache(restaurantId);
    return data;
  }

  /**
   * Set product availability
   */
  async setAvailability(restaurantId: string, productId: string, available: boolean, token: string) {
    const sb = this.supabase.userClient(token);
    const data = unwrap(
      await sb
        .from('products')
        .update({ available: Boolean(available), updated_at: new Date().toISOString() })
        .eq('id', productId)
        .eq('restaurant_id', restaurantId)
        .select()
        .single(),
      'Product not found',
    );
    await this.invalidateCache(restaurantId);
    return data;
  }

  /**
   * Delete a product
   */
  async delete(restaurantId: string, productId: string, token: string) {
    const sb = this.supabase.userClient(token);
    unwrap(await sb.from('products').delete().eq('id', productId).eq('restaurant_id', restaurantId).select('id').single(), 'Product not found');
    await this.invalidateCache(restaurantId);
    return { deleted: true };
  }

  /**
   * Invalidate all product-related cache keys
   */
  private async invalidateCache(restaurantId: string) {
    await this.cache.del(this.buildMenuKey(restaurantId));
    await this.cache.del(this.buildProductsKey(restaurantId, false));
    await this.cache.del(this.buildProductsKey(restaurantId, true));
  }

  // Cache key builders
  private buildMenuKey(restaurantId: string): string {
    return `baros:api:menu:${restaurantId}`;
  }

  private buildProductsKey(restaurantId: string, availableOnly: boolean): string {
    return `baros:api:products:${restaurantId}:${availableOnly ? 'available' : 'all'}`;
  }
}
