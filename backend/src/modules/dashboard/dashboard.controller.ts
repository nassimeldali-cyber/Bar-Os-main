import { Controller, Get, Param, Req, Inject } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../../database/supabase.service';
import { ICACHE_PROVIDER } from '../../cache/cache-provider.interface';
import type { ICacheProvider } from '../../cache/cache-provider.interface';
import { Roles, type AuthenticatedRequest } from '../../common/guards/auth.guard';

@ApiTags('dashboard')
@ApiBearerAuth()
@Controller('restaurants/:restaurantId/dashboard')
export class DashboardController {
  constructor(
    private readonly supabase: SupabaseService,
    @Inject(ICACHE_PROVIDER) private readonly cache: ICacheProvider,
  ) {}

  /** Manager KPIs — short-lived cached (15s), computed from authoritative DB. */
  @Get()
  @Roles('MANAGER')
  async summary(@Param('restaurantId') restaurantId: string, @Req() req: AuthenticatedRequest) {
    const cacheKey = `baros:api:dash:${restaurantId}`;
    const cached = await this.cache.get<Record<string, unknown>>(cacheKey);
    if (cached) return { ...cached, _cached: true };

    const sb = this.supabase.userClient(req.headers.authorization);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const [sessions, orders, payments, pendingServices, staff] = await Promise.all([
      sb.from('table_sessions').select('id', { count: 'exact', head: true }).eq('restaurant_id', restaurantId).in('status', ['OPEN', 'ADDITION_REQUESTED', 'PAYMENT_PENDING']),
      sb.from('orders').select('id,status,total,created_at').eq('restaurant_id', restaurantId).gte('created_at', todayStart.toISOString()),
      sb.from('payments').select('amount,method,created_at').eq('restaurant_id', restaurantId).gte('created_at', todayStart.toISOString()),
      sb.from('service_requests').select('id', { count: 'exact', head: true }).eq('restaurant_id', restaurantId).eq('status', 'PENDING'),
      sb.from('restaurant_users').select('user_id, role, profiles(full_name, is_active)').eq('restaurant_id', restaurantId),
    ]);

    const dayOrders = orders.data ?? [];
    const dayPayments = payments.data ?? [];
    const revenue = dayPayments.reduce((s: number, p: any) => s + Number(p.amount ?? 0), 0);

    const summary = {
      activeSessions: sessions.count ?? 0,
      ordersToday: dayOrders.length,
      ordersByStatus: dayOrders.reduce((acc: Record<string, number>, o: any) => {
        acc[o.status] = (acc[o.status] ?? 0) + 1;
        return acc;
      }, {}),
      revenueToday: revenue,
      pendingServiceRequests: pendingServices.count ?? 0,
      staffCount: (staff.data ?? []).length,
      generatedAt: new Date().toISOString(),
    };
    await this.cache.set(cacheKey, summary, 15);
    return { ...summary, _cached: false };
  }
}
