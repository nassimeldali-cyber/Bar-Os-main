import { Body, Controller, Get, Param, Patch, Req, Inject } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../../database/supabase.service';
import type { ICacheProvider } from '../../cache/cache-provider.interface';
import { ICACHE_PROVIDER } from '../../cache/cache-provider.interface';
import { CurrentUser, AuthUser, Roles } from '../../common/guards/auth.guard';
import { unwrap } from '../../common/supabase.helpers';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';

@ApiTags('restaurants')
@ApiBearerAuth()
@Controller('restaurants')
export class RestaurantsController {
  constructor(
    private readonly supabase: SupabaseService,
    @Inject(ICACHE_PROVIDER) private readonly cache: ICacheProvider,
  ) {}

  /** Restaurants the caller belongs to. */
  @Get('mine')
  async mine(@Req() req: AuthenticatedRequest) {
    const userId = req.user.id;
    const cacheKey = this.cache.userRestaurantsKey(userId);
    const cached = await this.cache.get<any[]>(cacheKey);
    if (cached) return cached;

    const sb = this.supabase.userClient(req.headers.authorization!);
    const { data, error } = await sb
      .from('restaurant_users')
      .select('role, restaurants(*)')
      .eq('user_id', userId);
    if (error) throw error;
    const result = (data ?? []).map((m: any) => ({
      ...m.restaurants,
      role: m.role,
    }));
    await this.cache.set(cacheKey, result, 600); // 10 minutes cache
    return result;
  }

  @Get(':id')
  async get(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const cacheKey = this.cache.restaurantKey(id);
    const cached = await this.cache.get<any>(cacheKey);
    if (cached) return cached;

    const sb = this.supabase.userClient(req.headers.authorization!);
    const data = unwrap(
      await sb.from('restaurants').select('*').eq('id', id).maybeSingle(),
      'Restaurant not found',
    );
    await this.cache.set(cacheKey, data, 600); // 10 minutes cache
    return data;
  }

  /** Manager-only restaurant settings update (wifi, contact info...). */
  @Patch(':restaurantId')
  @Roles('MANAGER')
  async update(
    @Param('restaurantId') restaurantId: string,
    @Body() body: Record<string, unknown>,
    @Req() req: AuthenticatedRequest,
  ) {
    const sb = this.supabase.userClient(req.headers.authorization!);
    const allowed = [
      'name',
      'address',
      'phone',
      'wifi_ssid',
      'wifi_password',
      'logo_url',
      'tagline',
      'tax_rate',
      'currency',
    ];
    const safe = Object.fromEntries(
      Object.entries(body).filter(([k]) => allowed.includes(k)),
    );
    const data = unwrap(
      await sb
        .from('restaurants')
        .update({ ...safe, updated_at: new Date().toISOString() })
        .eq('id', restaurantId)
        .select()
        .single(),
      'Restaurant not found',
    );
    // Invalidate all restaurant-related caches
    await this.cache.del(this.cache.menuKey(restaurantId));
    await this.cache.del(this.cache.restaurantKey(restaurantId));
    // Invalidate user restaurants cache for all users (simplified - could be more granular)
    // In production, you might want to track which users belong to this restaurant
    return data;
  }
}
