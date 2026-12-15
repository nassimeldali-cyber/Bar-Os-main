import { createParamDecorator, ExecutionContext, SetMetadata, CanActivate, ExecutionContext as EC, Injectable, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SupabaseService } from '../../database/supabase.service';

export interface AuthUser {
  id: string;
  email?: string;
}

/** Authenticated HTTP request: JwtAuthGuard attaches `user` and the raw bearer header. */
export interface AuthenticatedRequest {
  user: AuthUser;
  headers: { authorization?: string };
  [key: string]: unknown;
}

export const Public = () => SetMetadata('isPublic', true);
export const Roles = (...roles: string[]) => SetMetadata('roles', roles);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});

/**
 * Verifies the Supabase JWT on every request and attaches req.user.
 * All restaurant-scoped authorization is additionally enforced by RLS
 * (user-scoped client) and explicit membership checks in services.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly supabase: SupabaseService, private readonly reflector: Reflector) {}

  async canActivate(context: EC): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>('isPublic', [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();
    const user = await this.supabase.verifyUser(req.headers.authorization);
    req.user = user;
    return true;
  }
}

/** Role guard — checks restaurant_users.role for the given restaurant. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly supabase: SupabaseService, private readonly reflector: Reflector) {}

  async canActivate(context: EC): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<string[]>('roles', [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true;

    const req = context.switchToHttp().getRequest();
    const restaurantId = req.params?.restaurantId ?? req.body?.restaurant_id ?? req.query?.restaurant_id;
    if (!restaurantId) throw new ForbiddenException('restaurant_id is required for role checks.');

    const sb = this.supabase.userClient(req.headers.authorization);
    const { data, error } = await sb
      .from('restaurant_users')
      .select('role')
      .eq('restaurant_id', restaurantId)
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (error || !data || !required.includes(data.role)) {
      throw new ForbiddenException('Insufficient role for this restaurant.');
    }
    return true;
  }
}
