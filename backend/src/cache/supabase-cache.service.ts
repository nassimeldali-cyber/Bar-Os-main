import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ICacheProvider, ICACHE_PROVIDER } from './cache-provider.interface';
import { SupabaseService } from '../database/supabase.service';

/**
 * SupabaseCacheService - 100% Supabase-backed cache (replaces Upstash Redis).
 *
 * All cache reads/writes go through the `api_cache` table in Supabase.
 * RLS on api_cache enforces restaurant-scoped isolation; when RLS blocks a
 * cache read/write, the service degrades gracefully (cache miss / no-op)
 * so the API keeps working on Supabase alone.
 *
 * Implements ICacheProvider for Dependency Inversion Principle.
 */
@Injectable()
export class SupabaseCacheService implements ICacheProvider {
  private readonly logger = new Logger(SupabaseCacheService.name);
  readonly enabled = true;

  constructor(
    private readonly config: ConfigService,
    private readonly supabase: SupabaseService,
  ) {}

  private sb() {
    return this.supabase.adminClient();
  }

  async get<T>(key: string): Promise<T | null> {
    try {
      const { data, error } = await this.sb()
        .from('api_cache')
        .select('value')
        .eq('key', key)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();

      if (error) {
        this.logger.warn(`cache.get failed for ${key}: ${error.message}`);
        return null;
      }
      return (data?.value as T) ?? null;
    } catch (err) {
      this.logger.warn(`cache.get failed for ${key}: ${(err as Error).message}`);
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    try {
      const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
      await this.sb().from('api_cache').upsert(
        { key, value, expires_at: expiresAt, updated_at: new Date().toISOString() },
        { onConflict: 'key' },
      );
    } catch (err) {
      this.logger.warn(`cache.set failed for ${key}: ${(err as Error).message}`);
    }
  }

  async del(key: string): Promise<void> {
    try {
      await this.sb().from('api_cache').delete().eq('key', key);
    } catch (err) {
      this.logger.warn(`cache.del failed for ${key}: ${(err as Error).message}`);
    }
  }

  isAvailable(): boolean {
    return true;
  }

  menuKey(restaurantId: string): string {
    return `baros:api:menu:${restaurantId}`;
  }

  categoriesKey(restaurantId: string): string {
    return `baros:api:categories:${restaurantId}`;
  }

  productsKey(restaurantId: string, availableOnly = false): string {
    return `baros:api:products:${restaurantId}:${availableOnly ? 'available' : 'all'}`;
  }

  tablesKey(restaurantId: string, includeInactive = false): string {
    return `baros:api:tables:${restaurantId}:${includeInactive ? 'all' : 'active'}`;
  }

  restaurantKey(restaurantId: string): string {
    return `baros:api:restaurant:${restaurantId}`;
  }

  userRestaurantsKey(userId: string): string {
    return `baros:api:user:restaurants:${userId}`;
  }

  ordersKey(restaurantId: string): string {
    return `baros:api:orders:${restaurantId}`;
  }

  async invalidateRestaurant(restaurantId: string): Promise<void> {
    try {
      await this.sb().from('api_cache').delete().eq('restaurant_id', restaurantId);
    } catch (err) {
      this.logger.warn(`invalidateRestaurant failed for ${restaurantId}: ${(err as Error).message}`);
    }
  }

  async rateLimit(): Promise<boolean> {
    return true; // fail-open: no Redis rate limiting in pure-Supabase mode
  }

  async ping(): Promise<boolean> {
    try {
      const { error } = await this.sb().from('api_cache').select('id').limit(1);
      return !error;
    } catch {
      return false;
    }
  }
}
