import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { SupabaseService } from '../../database/supabase.service';
import { CurrentUser } from '../../common/guards/auth.guard';
import type { AuthUser } from '../../common/guards/auth.guard';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';

@ApiTags('auth')
@ApiBearerAuth()
@Controller('auth')
export class AuthController {
  constructor(private readonly supabase: SupabaseService) {}

  /** Current user profile + restaurant memberships (role per restaurant). */
  @Get('me')
  @Throttle({ default: { limit: 60, ttl: 60 } }) // 60 requests per minute
  async me(@CurrentUser() user: AuthUser, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    const [{ data: profile }, { data: memberships }] = await Promise.all([
      sb.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      sb.from('restaurant_users').select('restaurant_id, role, restaurants(id, name, slug)').eq('user_id', user.id),
    ]);
    return { user: { id: user.id, email: user.email }, profile, memberships: memberships ?? [] };
  }
}
