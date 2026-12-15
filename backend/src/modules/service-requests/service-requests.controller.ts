import { Controller, Get, Param, Patch, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../../database/supabase.service';
import { unwrap, unwrapRpc } from '../../common/supabase.helpers';

@ApiTags('service-requests')
@ApiBearerAuth()
@Controller()
export class ServiceRequestsController {
  constructor(private readonly supabase: SupabaseService) {}

  @Get('restaurants/:restaurantId/service-requests')
  async list(@Param('restaurantId') restaurantId: string, @Query('status') status: string, @Req() req: any) {
    const sb = this.supabase.userClient(req.headers.authorization);
    let q = sb.from('service_requests').select('*, tables(table_number)').eq('restaurant_id', restaurantId).order('created_at', { ascending: false }).limit(100);
    if (status) q = q.eq('status', status);
    return unwrap(await q);
  }

  @Patch('service-requests/:requestId/resolve')
  async resolve(@Param('requestId') requestId: string, @Req() req: any) {
    const sb = this.supabase.userClient(req.headers.authorization);
    return unwrapRpc(await sb.rpc('staff_resolve_service_request', { p_request_id: requestId }));
  }
}
