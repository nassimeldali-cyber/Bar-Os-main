/**
 * ICacheProvider - Interface for cache implementations
 *
 * Dependency Inversion Principle: High-level modules depend on abstractions.
 * Includes tenant-safe cache key builders so services don't duplicate key logic.
 */
export interface ICacheProvider {
  /**
   * Get a value from cache
   */
  get<T>(key: string): Promise<T | null>;

  /**
   * Set a value in cache with TTL in seconds
   */
  set(key: string, value: unknown, ttl: number): Promise<void>;

  /**
   * Delete a key from cache
   */
  del(key: string): Promise<void>;

  /**
   * Check if cache is available
   */
  isAvailable(): boolean;

  // ---- Tenant-safe cache key builders ----

  menuKey(restaurantId: string): string;
  categoriesKey(restaurantId: string): string;
  productsKey(restaurantId: string, availableOnly?: boolean): string;
  tablesKey(restaurantId: string, includeInactive?: boolean): string;
  restaurantKey(restaurantId: string): string;
  userRestaurantsKey(userId: string): string;
  ordersKey(restaurantId: string): string;

  /** Invalidate all cache keys for a restaurant. */
  invalidateRestaurant(restaurantId: string): Promise<void>;
}

/** Injection token for ICacheProvider (NestJS cannot inject interfaces directly). */
export const ICACHE_PROVIDER = 'ICACHE_PROVIDER';
