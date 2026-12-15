import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../../database/supabase.service';
import { unwrap, unwrapRpc } from '../../common/supabase.helpers';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';

@ApiTags('orders')
@ApiBearerAuth()
@Controller()
export class OrdersController {
  constructor(private readonly supabase: SupabaseService) {}

  @Get('restaurants/:restaurantId/orders')
  async list(@Param('restaurantId') restaurantId: string, @Query('session_id') sessionId: string, @Query('status') status: string, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    let q = sb.from('orders').select('*, order_items(*)').eq('restaurant_id', restaurantId).order('created_at', { ascending: false }).limit(200);
    if (sessionId) q = q.eq('session_id', sessionId);
    if (status) q = q.eq('status', status);
    return unwrap(await q);
  }

  @Get('orders/:orderId')
  async get(@Param('orderId') orderId: string, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    const order = unwrap<any>(await sb.from('orders').select('*').eq('id', orderId).maybeSingle(), 'Order not found');
    const items = unwrap<any[]>(await sb.from('order_items').select('*').eq('order_id', orderId));
    return { ...order, items };
  }

  /** Status transition — validated server-side by staff_update_order_status RPC. */
  @Patch('orders/:orderId/status')
  async updateStatus(@Param('orderId') orderId: string, @Body() body: { status: string }, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    return unwrapRpc(await sb.rpc('staff_update_order_status', {
      p_order_id: orderId,
      p_status: body?.status,
    }));
  }

  /** Manual POS transmission — staff_transmit_order_to_pos RPC. */
  @Post('orders/:orderId/transmit')
  async transmit(@Param('orderId') orderId: string, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    return unwrapRpc(await sb.rpc('staff_transmit_order_to_pos', { p_order_id: orderId }));
  }
}
