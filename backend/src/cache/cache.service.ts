import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from '@upstash/redis';
import { Ratelimit } from '@upstash/ratelimit';
import { ICacheProvider } from './cache-provider.interface';

/**
 * Upstash Redis cache — OPTIONAL infrastructure.
 * If UPSTASH_REDIS_REST_URL/TOKEN are absent or Redis fails, every method
 * degrades gracefully (miss / no-op) so the API keeps working on Supabase.
 * Redis is never authoritative for orders, payments or sessions.
 * 
 * Implements ICacheProvider for Dependency Inversion Principle.
 */
@Injectable()
export class CacheService implements ICacheProvider {
  private readonly logger = new Logger(CacheService.name);
  private redis: Redis | null = null;
  private readonly limiters = new Map<string, Ratelimit>();
  readonly enabled: boolean;

  constructor(private readonly config: ConfigService) {
    const url = this.config.get<string>('app.upstashRedisRestUrl');
    const token = this.config.get<string>('app.upstashRedisRestToken');
    this.enabled = Boolean(url && token);
    if (this.enabled) {
      this.redis = new Redis({ url: url!, token: token! });
    } else {
      this.logger.warn('Upstash Redis not configured — cache and Redis rate limits disabled.');
    }
  }

  isAvailable(): boolean {
    return this.enabled && this.redis !== null;
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.redis) return null;
    try {
      return (await this.redis.get<T>(key)) ?? null;
    } catch (err) {
      this.logger.warn(`cache.get failed for ${key}: ${(err as Error).message}`);
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (!this.redis) return;
    try {
      await this.redis.set(key, value, { ex: ttlSeconds });
    } catch (err) {
      this.logger.warn(`cache.set failed for ${key}: ${(err as Error).message}`);
    }
  }

  /** Explicit-key delete only — never wildcard scans. */
  async del(key: string): Promise<void> {
    if (!this.redis) return;
    try {
      await this.redis.del(key);
    } catch (err) {
      this.logger.warn(`cache.del failed for ${key}: ${(err as Error).message}`);
    }
  }

  /** Tenant-safe cache key builders. */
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

  /** Invalidate all cache keys for a restaurant. */
  async invalidateRestaurant(restaurantId: string): Promise<void> {
    if (!this.redis) return;
    try {
      const keys = [
        this.menuKey(restaurantId),
        this.categoriesKey(restaurantId),
        this.productsKey(restaurantId, false),
        this.productsKey(restaurantId, true),
        this.tablesKey(restaurantId, false),
        this.tablesKey(restaurantId, true),
        this.restaurantKey(restaurantId),
      ];
      await Promise.all(keys.map((key) => this.del(key)));
    } catch (err) {
      this.logger.warn(`invalidateRestaurant failed for ${restaurantId}: ${(err as Error).message}`);
    }
  }

  /** Fixed-window rate limit via Upstash. Returns true when allowed. */
  async rateLimit(name: string, identifier: string, limit: number, window: `${number} s` | `${number} m`): Promise<boolean> {
    if (!this.redis) return true; // fail-open when Redis absent
    let limiter = this.limiters.get(name);
    if (!limiter) {
      limiter = new Ratelimit({
        redis: this.redis,
        limiter: window.endsWith('m')
          ? Ratelimit.slidingWindow(limit, window as `${number} m`)
          : Ratelimit.slidingWindow(limit, window),
        prefix: `baros:api:rl:${name}`,
      });
      this.limiters.set(name, limiter);
    }
    try {
      const res = await limiter.limit(identifier);
      return res.success;
    } catch (err) {
      this.logger.warn(`rateLimit ${name} failed (fail-open): ${(err as Error).message}`);
      return true;
    }
  }

  async ping(): Promise<boolean> {
    if (!this.redis) return false;
    try {
      return (await this.redis.ping()) === 'PONG';
    } catch {
      return false;
    }
  }
}
