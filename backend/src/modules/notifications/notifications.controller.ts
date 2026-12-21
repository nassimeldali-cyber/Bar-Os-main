import { Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../../database/supabase.service';
import { unwrap } from '../../common/supabase.helpers';
import { Roles, type AuthenticatedRequest } from '../../common/guards/auth.guard';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller()
export class NotificationsController {
  constructor(private readonly supabase: SupabaseService) {}

  @Get('restaurants/:restaurantId/notifications')
  @Roles('MANAGER', 'SERVER')
  async list(@Param('restaurantId') restaurantId: string, @Query('unread') unread: string, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    let q = sb.from('notifications').select('*').eq('restaurant_id', restaurantId).order('created_at', { ascending: false }).limit(100);
    if (unread === 'true') q = q.eq('is_read', false);
    return unwrap(await q);
  }

  @Patch('notifications/:notificationId/read')
  @Roles('MANAGER', 'SERVER')
  async markRead(@Param('notificationId') notificationId: string, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    return unwrap(await sb.from('notifications').update({ is_read: true }).eq('id', notificationId).select().single());
  }

  @Post('restaurants/:restaurantId/notifications/read-all')
  @Roles('MANAGER', 'SERVER')
  async markAllRead(@Param('restaurantId') restaurantId: string, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    await sb.from('notifications').update({ is_read: true }).eq('restaurant_id', restaurantId).eq('is_read', false);
    return { ok: true };
  }
}
