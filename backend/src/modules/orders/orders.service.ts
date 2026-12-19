import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../../database/supabase.service';
import type { ICacheProvider } from '../../cache/cache-provider.interface';
import { ICACHE_PROVIDER } from '../../cache/cache-provider.interface';
import { unwrap, unwrapRpc } from '../../common/supabase.helpers';
import { UpdateOrderStatusDto } from './dto/order.dto';

/**
 * OrdersService - Business logic for order management
 *
 * Single Responsibility: Encapsulates all order-related business operations.
 * Controllers only handle HTTP concerns (params, body, response).
 * Dependency Inversion: Depends on ICacheProvider abstraction, not concrete CacheService.
 */
@Injectable()
export class OrdersService {
  constructor(
    private readonly supabase: SupabaseService,
    @Inject(ICACHE_PROVIDER) private readonly cache: ICacheProvider,
  ) {}

  /** List orders for a restaurant, optionally filtered by session or status. */
  async list(restaurantId: string, sessionId?: string, status?: string, token?: string) {
    const sb = this.supabase.userClient(token);
    let q = sb
      .from('orders')
      .select('*, order_items(*)')
      .eq('restaurant_id', restaurantId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (sessionId) q = q.eq('session_id', sessionId);
    if (status) q = q.eq('status', status);
    const data = unwrap(await q);
    await this.cache.del(this.cache.ordersKey(restaurantId));
    return data;
  }

  /** Get a single order with its items. */
  async get(orderId: string, token?: string) {
    const sb = this.supabase.userClient(token);
    const order = unwrap(
      await sb.from('orders').select('*').eq('id', orderId).maybeSingle(),
      'Order not found',
    );
    const items = unwrap<any[]>(await sb.from('order_items').select('*').eq('order_id', orderId));
    return { ...(order ?? {}), items };
  }

  /** Transition order status via the server-side RPC (validates transitions). */
  async updateStatus(orderId: string, status: string, token?: string) {
    const sb = this.supabase.userClient(token);
    return unwrapRpc(
      await sb.rpc('staff_update_order_status', {
        p_order_id: orderId,
        p_status: status,
      }),
    );
  }

  /** Transmit order to POS via the server-side RPC. */
  async transmit(orderId: string, token?: string) {
    const sb = this.supabase.userClient(token);
    return unwrapRpc(await sb.rpc('staff_transmit_order_to_pos', { p_order_id: orderId }));
  }
}
