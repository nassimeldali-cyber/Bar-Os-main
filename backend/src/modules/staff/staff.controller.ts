import { BadRequestException, Body, Controller, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../../database/supabase.service';
import { CurrentUser, Roles } from '../../common/guards/auth.guard';
import type { AuthUser } from '../../common/guards/auth.guard';
import { unwrap } from '../../common/supabase.helpers';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';

/**
 * Staff management — the ONLY module allowed to use the service-role client,
 * and only for auth.admin.createUser (Supabase Auth user provisioning).
 * Profile/membership writes still go through the user-scoped client so RLS applies.
 */
@ApiTags('staff')
@ApiBearerAuth()
@Controller('restaurants/:restaurantId/staff')
export class StaffController {
  constructor(private readonly supabase: SupabaseService) {}

  @Post()
  @Roles('MANAGER')
  async create(@Param('restaurantId') restaurantId: string, @Body() body: any, @Req() req: AuthenticatedRequest, @CurrentUser() caller: AuthUser) {
    const { username, fullName, email, password } = body ?? {};
    if (!username || !fullName || !email || !password || String(password).length < 8) {
      throw new BadRequestException('username, fullName, email and password (min 8) are required.');
    }

    // 1. Create the Supabase Auth user (service role — no user JWT can do this).
    const admin = this.supabase.adminClient();
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: String(email).toLowerCase(),
      password: String(password),
      email_confirm: true,
      user_metadata: { full_name: fullName, username: String(username).toUpperCase(), role: 'SERVER' },
    });
    if (createErr || !created?.user) {
      throw new BadRequestException(createErr?.message ?? 'Failed to create auth user.');
    }
    const userId = created.user.id;

    // 2. Profile + membership via the CALLER's client (RLS-checked).
    const sb = this.supabase.userClient(req.headers.authorization);
    const profile = unwrap(
      await sb.from('profiles').upsert({
        id: userId,
        email: String(email).toLowerCase(),
        full_name: fullName,
        username: String(username).toUpperCase(),
        role: 'SERVER',
        is_active: true,
      }).select().single(),
    );
    await sb.from('restaurant_users').upsert(
      { restaurant_id: restaurantId, user_id: userId, role: 'SERVER' },
      { onConflict: 'restaurant_id,user_id' },
    );
    await sb.from('audit_logs').insert({
      restaurant_id: restaurantId,
      user_id: caller.id,
      user_name: caller.email ?? 'Manager',
      action: 'CREATE_SERVER',
      entity_type: 'PROFILE',
      entity_id: userId,
      details: { username, fullName, email },
    });
    return profile;
  }

  /** Activate/deactivate a staff profile (manager only). */
  @Patch(':userId/status')
  @Roles('MANAGER')
  async setStatus(@Param('restaurantId') restaurantId: string, @Param('userId') userId: string, @Body() body: { is_active: boolean }, @Req() req: AuthenticatedRequest) {
    const sb = this.supabase.userClient(req.headers.authorization);
    // Verify target belongs to this restaurant before touching the profile.
    const membership = unwrap(
      await sb.from('restaurant_users').select('user_id').eq('restaurant_id', restaurantId).eq('user_id', userId).maybeSingle(),
      'Staff member not found in this restaurant',
    );
    void membership;
    return unwrap(
      await sb.from('profiles').update({ is_active: Boolean(body?.is_active) }).eq('id', userId).select().single(),
    );
  }
}
