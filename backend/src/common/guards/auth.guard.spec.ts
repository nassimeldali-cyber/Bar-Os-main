import { JwtAuthGuard, RolesGuard } from './auth.guard';
import { UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

function ctx(req: any) {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as any;
}

describe('JwtAuthGuard', () => {
  const reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) } as any;
  const supabase: any = {
    verifyUser: jest.fn(async (auth?: string) => {
      if (!auth?.startsWith('Bearer ')) throw new UnauthorizedException('Missing Bearer token.');
      return { id: 'u1', email: 'a@b.c' };
    }),
  };

  it('allows public routes without token', async () => {
    reflector.getAllAndOverride.mockReturnValueOnce(true);
    const guard = new JwtAuthGuard(supabase, reflector);
    await expect(guard.canActivate(ctx({ headers: {} }))).resolves.toBe(true);
  });

  it('rejects missing token', async () => {
    const guard = new JwtAuthGuard(supabase, reflector);
    await expect(guard.canActivate(ctx({ headers: {} }))).rejects.toThrow(UnauthorizedException);
  });

  it('attaches verified user to request', async () => {
    const guard = new JwtAuthGuard(supabase, reflector);
    const req: any = { headers: { authorization: 'Bearer tok' } };
    await expect(guard.canActivate(ctx(req))).resolves.toBe(true);
    expect(req.user).toEqual({ id: 'u1', email: 'a@b.c' });
  });
});

describe('RolesGuard', () => {
  const reflector = { getAllAndOverride: jest.fn() };
  const supabase: any = { userClient: jest.fn() };

  it('passes when no roles required', async () => {
    reflector.getAllAndOverride.mockReturnValueOnce(undefined);
    const guard = new RolesGuard(supabase, reflector);
    await expect(guard.canActivate(ctx({ params: {}, headers: {} }))).resolves.toBe(true);
  });

  it('rejects when restaurant_id missing', async () => {
    reflector.getAllAndOverride.mockReturnValueOnce(['MANAGER']);
    const guard = new RolesGuard(supabase, reflector);
    await expect(guard.canActivate(ctx({ params: {}, body: {}, query: {}, user: { id: 'u' }, headers: {} }))).rejects.toThrow(ForbiddenException);
  });

  it('rejects non-member / wrong role', async () => {
    reflector.getAllAndOverride.mockReturnValueOnce(['MANAGER']);
    supabase.userClient.mockReturnValue({
      from: () => ({
        select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }),
      }),
    });
    const guard = new RolesGuard(supabase, reflector);
    const req = { params: { restaurantId: 'r1' }, body: {}, query: {}, user: { id: 'u' }, headers: { authorization: 'Bearer t' } };
    await expect(guard.canActivate(ctx(req))).rejects.toThrow(ForbiddenException);
  });
});
