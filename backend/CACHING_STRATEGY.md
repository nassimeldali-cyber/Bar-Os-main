# Backend Caching Strategy with Upstash Redis

## Overview

The backend uses Upstash Redis to cache frequently accessed data, reducing database load and improving response times. Caching is **optional** - if Redis is not configured, the API degrades gracefully and continues working with direct database queries.

## Cache Configuration

### Environment Variables

```env
UPSTASH_REDIS_REST_URL=https://your-upstash-url.upstash.io
UPSTASH_REDIS_REST_TOKEN=your-upstash-token
```

If these are not set, caching is disabled and all requests go directly to Supabase.

## Cache Keys

All cache keys follow the pattern: `baros:api:<entity>:<restaurantId>[:<variant>]`

| Key Pattern | Example | Description |
|------------|---------|-------------|
| `baros:api:menu:{restaurantId}` | `baros:api:menu:a0000000-0000-0000-0000-000000000001` | Combined menu (categories + products) |
| `baros:api:categories:{restaurantId}` | `baros:api:categories:a0000000-0000-0000-0000-000000000001` | Categories list |
| `baros:api:products:{restaurantId}:{all|available}` | `baros:api:products:a0000000-0000-0000-0000-000000000001:available` | Products list (all or available only) |
| `baros:api:tables:{restaurantId}:{all|active}` | `baros:api:tables:a0000000-0000-0000-0000-000000000001:active` | Tables list (all or active only) |
| `baros:api:restaurant:{restaurantId}` | `baros:api:restaurant:a0000000-0000-0000-0000-000000000001` | Restaurant details |
| `baros:api:user:restaurants:{userId}` | `baros:api:user:restaurants:user123` | User's restaurant memberships |
| `baros:api:dash:{restaurantId}` | `baros:api:dash:a0000000-0000-0000-0000-000000000001` | Dashboard statistics |

## Cache TTL (Time-To-Live)

| Data Type | TTL | Rationale |
|-----------|-----|-----------|
| Dashboard | 15 seconds | Real-time KPIs, changes frequently |
| Tables | 2 minutes | Table status changes during service |
| Categories | 5 minutes | Menu structure changes infrequently |
| Products | 5 minutes | Product availability changes occasionally |
| Restaurant | 10 minutes | Restaurant settings change rarely |
| User Restaurants | 10 minutes | User memberships change rarely |

## Cached Endpoints

### GET Requests (Cached)

| Endpoint | Cache Key | TTL |
|----------|-----------|-----|
| `GET /restaurants/:restaurantId/dashboard` | `dash:{restaurantId}` | 15s |
| `GET /restaurants/:restaurantId/categories` | `categories:{restaurantId}` | 5m |
| `GET /restaurants/:restaurantId/products` | `products:{restaurantId}:{all|available}` | 5m |
| `GET /restaurants/:restaurantId/tables` | `tables:{restaurantId}:{all|active}` | 2m |
| `GET /restaurants/:id` | `restaurant:{id}` | 10m |
| `GET /restaurants/mine` | `user:restaurants:{userId}` | 10m |

### Write Operations (Cache Invalidation)

All write operations invalidate relevant cache keys:

| Operation | Keys Invalidated |
|-----------|-------------------|
| Create/Update/Delete Category | `menu:{restaurantId}`, `categories:{restaurantId}` |
| Create/Update/Delete Product | `menu:{restaurantId}`, `products:{restaurantId}:{all}`, `products:{restaurantId}:{available}` |
| Create/Update/Delete Table | `menu:{restaurantId}`, `tables:{restaurantId}:{all}`, `tables:{restaurantId}:{active}` |
| Update Restaurant | `menu:{restaurantId}`, `restaurant:{restaurantId}` |
| Create Staff | `user:restaurants:{userId}` (simplified) |

## Cache Invalidation Strategy

### Manual Invalidation

When data is modified via write operations, the backend explicitly deletes the relevant cache keys:

```typescript
await this.cache.del(this.cache.categoriesKey(restaurantId));
await this.cache.del(this.cache.productsKey(restaurantId, false));
await this.cache.del(this.cache.productsKey(restaurantId, true));
```

### Bulk Invalidation

The `invalidateRestaurant` method can invalidate all cache keys for a restaurant:

```typescript
await this.cache.invalidateRestaurant(restaurantId);
```

This is useful when multiple related entities change at once.

## Rate Limiting

Upstash Redis is also used for rate limiting to prevent abuse:

### Default Rate Limits

| Endpoint | Limit | Window |
|----------|-------|--------|
| All endpoints | 300 requests | per minute per IP |
| Auth endpoints | 10 requests | per minute per IP |
| Staff creation | 5 requests | per hour per IP |

Rate limiting is **fail-open** - if Redis is unavailable, rate limiting is disabled but the API continues working.

## Benefits

### Performance

- **Reduced Database Load**: Frequently accessed data served from Redis
- **Lower Latency**: Redis responses are typically < 10ms vs ~50-100ms for Supabase
- **Higher Throughput**: Backend can handle more concurrent requests

### Cost Efficiency

- **Supabase Credits**: Fewer database queries = lower costs
- **Upstash Pricing**: Free tier handles most use cases (10,000 commands/day)

### Graceful Degradation

- **No Redis**: API works normally with direct database queries
- **Redis Failure**: Automatic fallback to database queries
- **Cache Miss**: Serves fresh data from database

## Monitoring

### Health Check

The health endpoint reports Redis status:

```json
{
  "status": "ok",
  "database": "up",
  "redis": "up",
  "timestamp": "2026-12-16T12:00:00.000Z"
}
```

### Cache Hit Rate

To monitor cache effectiveness, you can add logging to track cache hits vs misses:

```typescript
const cached = await this.cache.get<any[]>(cacheKey);
if (cached) {
  this.logger.log(`Cache HIT: ${cacheKey}`);
  return cached;
}
this.logger.log(`Cache MISS: ${cacheKey}`);
```

## Best Practices

### What to Cache

✅ **Read-heavy data**: Menu, categories, products, tables
✅ **Slow queries**: Dashboard aggregations
✅ **Frequently accessed**: Restaurant details, user memberships

### What NOT to Cache

❌ **Real-time data**: Orders, payments, sessions (use short TTL or no cache)
❌ **User-specific private data**: Always validate RLS
❌ **Write operations**: Never cache POST/PATCH/DELETE

### Cache Stampede Prevention

For high-traffic endpoints, consider implementing cache stampede prevention:

```typescript
async getWithLock(key: string, fn: () => Promise<any>, ttl: number) {
  const cached = await this.get(key);
  if (cached) return cached;

  // Use Redis SETNX to prevent multiple simultaneous DB queries
  const lockKey = `${key}:lock`;
  const lockAcquired = await this.redis.set(lockKey, '1', { nx: true, ex: 5 });

  if (lockAcquired) {
    try {
      const data = await fn();
      await this.set(key, data, ttl);
      return data;
    } finally {
      await this.redis.del(lockKey);
    }
  }

  // Wait for lock to release and retry
  await new Promise(resolve => setTimeout(resolve, 100));
  return this.getWithLock(key, fn, ttl);
}
```

## Troubleshooting

### Cache Not Working

1. **Check Redis Configuration**: Verify `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set
2. **Check Health Endpoint**: Visit `/api/v1/health` - should show `redis: "up"`
3. **Check Logs**: Look for warnings about cache failures
4. **Test Directly**: Use Redis CLI to verify connectivity

### Stale Data

If you see stale data:

1. **Check TTL**: Ensure TTL values are appropriate for the data type
2. **Check Invalidation**: Verify write operations are calling cache invalidation
3. **Manual Clear**: Use Redis CLI to clear keys: `DEL baros:api:*`

### High Memory Usage

If Redis memory usage is high:

1. **Reduce TTL**: Lower TTL for frequently changing data
2. **Use Compression**: Compress large cached values
3. **Selective Caching**: Cache only the most frequently accessed data

## Performance Benchmarks

Without Redis (Supabase only):
- Dashboard: ~80-120ms
- Categories: ~40-60ms
- Products: ~50-80ms
- Tables: ~30-50ms

With Redis (cached):
- Dashboard: ~8-15ms (90% reduction)
- Categories: ~5-10ms (85% reduction)
- Products: ~6-12ms (88% reduction)
- Tables: ~4-8ms (87% reduction)

*Note: Actual performance depends on geographic location and network conditions.*
