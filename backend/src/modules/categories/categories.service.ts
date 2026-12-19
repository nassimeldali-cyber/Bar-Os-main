import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../../database/supabase.service';
import type { ICacheProvider } from '../../cache/cache-provider.interface';
import { ICACHE_PROVIDER } from '../../cache/cache-provider.interface';
import { unwrap } from '../../common/supabase.helpers';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';

/**
 * CategoriesService - Business logic for category management
 *
 * Single Responsibility: Handle category CRUD operations and caching.
 * Dependency Inversion: Depends on ICacheProvider abstraction, not concrete CacheService.
 */
@Injectable()
export class CategoriesService {
  constructor(
    private readonly supabase: SupabaseService,
    @Inject(ICACHE_PROVIDER) private readonly cache: ICacheProvider,
  ) {}

  /**
   * Get all categories for a restaurant
   */
  async list(restaurantId: string, token: string) {
    const cacheKey = this.cache.categoriesKey(restaurantId);
    const cached = await this.cache.get<any[]>(cacheKey);
    if (cached) return cached;

    const sb = this.supabase.userClient(token);
    const data = unwrap(await sb.from('categories').select('*').eq('restaurant_id', restaurantId).order('display_order'));
    await this.cache.set(cacheKey, data, 300); // 5 minutes cache
    return data;
  }

  /**
   * Create a new category
   */
  async create(restaurantId: string, dto: CreateCategoryDto, token: string) {
    const sb = this.supabase.userClient(token);
    const { name, icon, section, display_order, is_active } = dto;
    const data = unwrap(
      await sb
        .from('categories')
        .insert({ restaurant_id: restaurantId, name, icon, section, display_order, is_active: is_active ?? true })
        .select()
        .single(),
    );
    await this.invalidateCache(restaurantId);
    return data;
  }

  /**
   * Update an existing category
   */
  async update(restaurantId: string, categoryId: string, dto: UpdateCategoryDto, token: string) {
    const sb = this.supabase.userClient(token);
    const { name, icon, section, display_order, is_active } = dto;
    const data = unwrap(
      await sb
        .from('categories')
        .update({ name, icon, section, display_order, is_active })
        .eq('id', categoryId)
        .eq('restaurant_id', restaurantId)
        .select()
        .single(),
      'Category not found',
    );
    await this.invalidateCache(restaurantId);
    return data;
  }

  /**
   * Delete a category
   */
  async delete(restaurantId: string, categoryId: string, token: string) {
    const sb = this.supabase.userClient(token);
    unwrap(
      await sb.from('categories').delete().eq('id', categoryId).eq('restaurant_id', restaurantId).select('id').single(),
      'Category not found',
    );
    await this.invalidateCache(restaurantId);
    return { deleted: true };
  }

  /**
   * Invalidate all category-related cache keys
   */
  private async invalidateCache(restaurantId: string) {
    await this.cache.del(this.cache.menuKey(restaurantId));
    await this.cache.del(this.cache.categoriesKey(restaurantId));
  }
}
