import { Body, Controller, Get, Param, Patch, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../../database/supabase.service';
import { CacheService } from '../../cache/cache.service';
import { CurrentUser, AuthUser, Roles } from '../../common/guards/auth.guard';
import { unwrap } from '../../common/supabase.helpers';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';

@ApiTags('restaurants')
@ApiBearerAuth()
@Controller('restaurants')
export class RestaurantsController {
  constructor(private readonly supabase: SupabaseService, private readonly cache: CacheService) {}

  /** Restaurants the caller belongs to. */
  @Get('mine')
  async mine(@Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    const { data, error } = await sb
      .from('restaurant_users')
      .select('role, restaurants(*)')
      .eq('user_id', (req.user as AuthUser).id);
    if (error) throw error;
    return (data ?? []).map((m: any) => ({ ...m.restaurants, role: m.role }));
  }

  @Get(':id')
  async get(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    const data = unwrap(await sb.from('restaurants').select('*').eq('id', id).maybeSingle(), 'Restaurant not found');
    return data;
  }

  /** Manager-only restaurant settings update (wifi, contact info...). */
  @Patch(':restaurantId')
  @Roles('MANAGER')
  async update(@Param('restaurantId') restaurantId: string, @Body() body: Record<string, unknown>, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    const allowed = ['name', 'address', 'phone', 'wifi_ssid', 'wifi_password', 'logo_url', 'tagline', 'tax_rate', 'currency'];
    const safe = Object.fromEntries(Object.entries(body).filter(([k]) => allowed.includes(k)));
    const data = unwrap(
      await sb.from('restaurants').update({ ...safe, updated_at: new Date().toISOString() }).eq('id', restaurantId).select().single(),
      'Restaurant not found',
    );
    await this.cache.del(this.cache.menuKey(restaurantId));
    return data;
  }
}
