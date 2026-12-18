/**
 * ICacheProvider - Interface for cache implementations
 * Dependency Inversion Principle: High-level modules depend on abstractions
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
}
