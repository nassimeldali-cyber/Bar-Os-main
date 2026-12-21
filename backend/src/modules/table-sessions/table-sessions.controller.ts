import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../../database/supabase.service';
import { unwrap } from '../../common/supabase.helpers';
import { Roles, type AuthenticatedRequest } from '../../common/guards/auth.guard';

@ApiTags('table-sessions')
@ApiBearerAuth()
@Controller()
export class TableSessionsController {
  constructor(private readonly supabase: SupabaseService) {}

  @Get('restaurants/:restaurantId/sessions')
  @Roles('MANAGER', 'SERVER')
  async list(@Param('restaurantId') restaurantId: string, @Query('status') status: string, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    let q = sb.from('table_sessions').select('*, tables(table_number, zone)').eq('restaurant_id', restaurantId).order('opened_at', { ascending: false });
    if (status) q = q.eq('status', status);
    return unwrap(await q);
  }

  @Get('tables/:tableId/session')
  @Roles('MANAGER', 'SERVER')
  async activeForTable(@Param('tableId') tableId: string, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    return unwrap(
      await sb.from('table_sessions').select('*').eq('table_id', tableId)
        .in('status', ['OPEN', 'ADDITION_REQUESTED', 'PAYMENT_PENDING'])
        .order('opened_at', { ascending: false }).limit(1).maybeSingle(),
    );
  }
}
