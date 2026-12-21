import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../../database/supabase.service';
import { unwrap, unwrapRpc } from '../../common/supabase.helpers';
import { Roles, type AuthenticatedRequest } from '../../common/guards/auth.guard';

@ApiTags('payments')
@ApiBearerAuth()
@Controller()
export class PaymentsController {
  constructor(private readonly supabase: SupabaseService) {}

  /** Confirms payment + closes session atomically (staff_confirm_payment RPC). */
  @Post('table-sessions/:sessionId/payments')
  @Roles('MANAGER', 'SERVER')
  async confirm(@Param('sessionId') sessionId: string, @Body() body: { method: string; notes?: string }, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    return unwrapRpc(await sb.rpc('staff_confirm_payment', {
      p_session_id: sessionId,
      p_method: body?.method,
      p_notes: body?.notes ?? null,
    }));
  }

  @Get('restaurants/:restaurantId/payments')
  @Roles('MANAGER', 'SERVER')
  async list(@Param('restaurantId') restaurantId: string, @Query('session_id') sessionId: string, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    let q = sb.from('payments').select('*').eq('restaurant_id', restaurantId).order('created_at', { ascending: false }).limit(200);
    if (sessionId) q = q.eq('session_id', sessionId);
    return unwrap(await q);
  }
}
