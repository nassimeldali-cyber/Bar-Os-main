import { BadRequestException, Body, Controller, ForbiddenException, NotFoundException, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { SupabaseService } from '../../database/supabase.service';
import { CurrentUser, JwtAuthGuard, Roles, RolesGuard } from '../../common/guards/auth.guard';
import type { AuthUser } from '../../common/guards/auth.guard';
import { unwrap } from '../../common/supabase.helpers';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';
import { CreateStaffDto, UpdateStaffStatusDto } from './dto/create-staff.dto';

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

  /**
   * Create a SERVER account. Restricted to MANAGER role for the target restaurant.
   * Defense-in-depth: the controller re-verifies MANAGER membership for the exact
   * restaurantId from the URL (not from the body), so cross-restaurant creation
   * and role tampering are impossible.
   */
  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('MANAGER')
  @Throttle({ default: { limit: 5, ttl: 3600 } }) // 5 per hour — sensitive operation
  async create(
    @Param('restaurantId') restaurantId: string,
    @Body() body: CreateStaffDto,
    @Req() req: AuthenticatedRequest,
    @CurrentUser() caller: AuthUser
  ) {
    const { username, fullName, email, password } = body;

    // Defense-in-depth: verify the caller is a MANAMBER of THIS restaurant.
    // The RolesGuard already does this, but we re-check here so the endpoint
    // is secure even if the guard is ever bypassed or misapplied.
    const sb = this.supabase.userClient(req.headers.authorization);
    const { data: membership, error: memErr } = await sb
      .from('restaurant_users')
      .select('role, user_id')
      .eq('restaurant_id', restaurantId)
      .eq('user_id', caller.id)
      .maybeSingle();

    if (memErr || !membership || membership.role !== 'MANAGER') {
      throw new ForbiddenException('Only a MANAGER of this restaurant can create SERVER accounts.');
    }

    // 1. Create the Supabase Auth user (service role — no user JWT can do this).
    // Supabase handles password hashing (bcrypt) server-side.
    const admin = this.supabase.adminClient();
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: email.toLowerCase(),
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, username: username.toUpperCase(), role: 'SERVER' },
    });
    if (createErr || !created?.user) {
      throw new BadRequestException(createErr?.message ?? 'Failed to create auth user.');
    }
    const userId = created.user.id;

    // 2. Profile + membership via the CALLER's client (RLS-checked).
    // Role is hardcoded to 'SERVER' — never trusted from the frontend.
    const profile = unwrap(
      await sb.from('profiles').upsert({
        id: userId,
        email: email.toLowerCase(),
        full_name: fullName,
        username: username.toUpperCase(),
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
  async setStatus(
    @Param('restaurantId') restaurantId: string,
    @Param('userId') userId: string,
    @Body() body: UpdateStaffStatusDto,
    @Req() req: AuthenticatedRequest
  ) {
    const sb = this.supabase.userClient(req.headers.authorization);
    // Defense-in-depth: verify the target is a member of THIS restaurant before
    // touching their profile (RLS on profiles may be permissive; don't rely on it).
    const membership = await sb
      .from('restaurant_users')
      .select('user_id')
      .eq('restaurant_id', restaurantId)
      .eq('user_id', userId)
      .maybeSingle();
    if (membership.error) throw new BadRequestException(membership.error.message);
    if (!membership.data) throw new NotFoundException('Staff member not found in this restaurant');
    return unwrap(
      await sb.from('profiles').update({ is_active: Boolean(body.is_active) }).eq('id', userId).select().single(),
    );
  }
}
