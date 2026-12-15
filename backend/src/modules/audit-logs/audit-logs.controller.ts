import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../../database/supabase.service';
import { CacheService } from '../../cache/cache.service';
import { unwrap } from '../../common/supabase.helpers';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';

@ApiTags('audit-logs')
@ApiBearerAuth()
@Controller('restaurants/:restaurantId/audit-logs')
export class AuditLogsController {
  constructor(private readonly supabase: SupabaseService) {}

  @Get()
  async list(@Param('restaurantId') restaurantId: string, @Query('limit') limit: string, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    return unwrap(
      await sb.from('audit_logs').select('*').eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false }).limit(Math.min(parseInt(limit ?? '200', 10) || 200, 500)),
    );
  }
}
