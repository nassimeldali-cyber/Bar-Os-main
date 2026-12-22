import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException } from '@nestjs/common';
import { StaffController } from './staff.controller';
import { SupabaseService } from '../../database/supabase.service';
import { CreateStaffDto } from './dto/create-staff.dto';
import type { AuthenticatedRequest } from '../../common/guards/auth.guard';

/** Build a mock Supabase client with chainable methods. Terminal methods
 * (maybeSingle, single) return promises by default and can be overridden
 * with mockResolvedValueOnce per test. */
function mockSbClient(): any {
  const chain: any = {
    from: jest.fn(() => chain),
    select: jest.fn(() => chain),
    eq: jest.fn(() => chain),
    maybeSingle: jest.fn(() => Promise.resolve({ data: null, error: null })),
    upsert: jest.fn(() => chain),
    insert: jest.fn(() => chain),
    single: jest.fn(() => Promise.resolve({ data: null, error: null })),
  };
  return chain;
}

describe('StaffController - server account creation (MANAGER only)', () => {
  let controller: StaffController;
  let supabase: jest.Mocked<SupabaseService>;
  let mockUserClient: any;
  let mockAdminClient: any;

  const callerManager = { id: 'manager-001', email: 'manager@test.tn' };
  const callerServer = { id: 'server-001', email: 'server@test.tn' };
  const callerOwner = { id: 'owner-001', email: 'owner@test.tn' };
  const restaurantId = 'rest-001';
  const otherRestaurantId = 'rest-002';

  const validDto: CreateStaffDto = {
    username: 'JDOE',
    fullName: 'Jean Dupont',
    email: 'jean.dupont@test.tn',
    password: 'StrongP@ssw0rd',
  };

  beforeEach(async () => {
    mockUserClient = mockSbClient();
    mockAdminClient = mockSbClient();
    mockAdminClient.auth = { admin: { createUser: jest.fn() } };

    supabase = {
      userClient: jest.fn(() => mockUserClient),
      adminClient: jest.fn(() => mockAdminClient),
      verifyUser: jest.fn(),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      controllers: [StaffController],
      providers: [{ provide: SupabaseService, useValue: supabase }],
    }).compile();

    controller = module.get<StaffController>(StaffController);
    jest.clearAllMocks();
  });

  const req = (user: any): AuthenticatedRequest =>
    ({ user, headers: { authorization: 'Bearer token' } } as any);

  describe('MANAGER creates SERVER account', () => {
    it('should ALLOW a MANAGER to create a SERVER account for their restaurant', async () => {
      // 1. Membership check: caller is MANAGER of restaurantId
      mockUserClient.maybeSingle.mockResolvedValueOnce({
        data: { role: 'MANAGER', user_id: callerManager.id },
        error: null,
      });
      // 2. Auth user creation
      mockAdminClient.auth.admin.createUser.mockResolvedValueOnce({
        data: { user: { id: 'new-server-id' } },
        error: null,
      });
      // 3. Profile upsert + select + single
      mockUserClient.single.mockResolvedValueOnce({
        data: {
          id: 'new-server-id',
          email: 'jean.dupont@test.tn',
          full_name: 'Jean Dupont',
          username: 'JDOE',
          role: 'SERVER',
          is_active: true,
        },
        error: null,
      });
      // 4. restaurant_users upsert + audit_logs insert (fire-and-forget style,
      //    chain returns `this` by default — no return value needed)

      const result = (await controller.create(restaurantId, validDto, req(callerManager), callerManager)) as any;

      expect(result.role).toBe('SERVER');
      expect(result.username).toBe('JDOE');
      expect(mockAdminClient.auth.admin.createUser).toHaveBeenCalledWith({
        email: 'jean.dupont@test.tn',
        password: 'StrongP@ssw0rd',
        email_confirm: true,
        user_metadata: {
          full_name: 'Jean Dupont',
          username: 'JDOE',
          role: 'SERVER',
        },
      });
      // Membership inserted with role 'SERVER'
      const memberCall = mockUserClient.upsert.mock.calls.find((c: any) =>
        c[0] && c[0].restaurant_id === restaurantId,
      );
      expect(memberCall).toBeDefined();
      expect(memberCall[0].role).toBe('SERVER');
      expect(memberCall[1]).toEqual({ onConflict: 'restaurant_id,user_id' });
    });
  });

  describe('Unauthenticated / no caller', () => {
    it('should FORBID creation when caller has no MANAGER membership', async () => {
      mockUserClient.maybeSingle.mockResolvedValueOnce({ data: null, error: null });

      await expect(
        controller.create(restaurantId, validDto, req(null), { id: '', email: '' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Non-MANAGER roles are rejected', () => {
    it('should FORBID an OWNER from creating a SERVER account', async () => {
      mockUserClient.maybeSingle.mockResolvedValueOnce({
        data: { role: 'OWNER', user_id: callerOwner.id },
        error: null,
      });

      await expect(
        controller.create(restaurantId, validDto, req(callerOwner), callerOwner),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should FORBID a SERVER from creating another SERVER account', async () => {
      mockUserClient.maybeSingle.mockResolvedValueOnce({
        data: { role: 'SERVER', user_id: callerServer.id },
        error: null,
      });

      await expect(
        controller.create(restaurantId, validDto, req(callerServer), callerServer),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should FORBID a CHEF from creating a SERVER account', async () => {
      mockUserClient.maybeSingle.mockResolvedValueOnce({
        data: { role: 'CHEF', user_id: 'chef-001' },
        error: null,
      });

      await expect(
        controller.create(restaurantId, validDto, req({ id: 'chef-001', email: 'chef@test.tn' }), { id: 'chef-001', email: 'chef@test.tn' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should FORBID a SUPER_ADMIN from creating a SERVER account', async () => {
      mockUserClient.maybeSingle.mockResolvedValueOnce({
        data: { role: 'SUPER_ADMIN', user_id: 'super-001' },
        error: null,
      });

      await expect(
        controller.create(restaurantId, validDto, req({ id: 'super-001', email: 'super@test.tn' }), { id: 'super-001', email: 'super@test.tn' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Cross-restaurant isolation', () => {
    it('should FORBID a MANAGER from creating a server for another restaurant', async () => {
      // Caller is not a member of the target restaurant (otherRestaurantId)
      mockUserClient.maybeSingle.mockResolvedValueOnce({ data: null, error: null });

      await expect(
        controller.create(otherRestaurantId, validDto, req(callerManager), callerManager),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Role tampering prevention', () => {
    it('should force role to SERVER regardless of any role field in the request', async () => {
      mockUserClient.maybeSingle.mockResolvedValueOnce({
        data: { role: 'MANAGER', user_id: callerManager.id },
        error: null,
      });
      mockAdminClient.auth.admin.createUser.mockResolvedValueOnce({
        data: { user: { id: 'new-server-id' } },
        error: null,
      });
      mockUserClient.single.mockResolvedValueOnce({
        data: { id: 'new-server-id', role: 'SERVER', is_active: true },
        error: null,
      });

      // Send a bogus role field — ValidationPipe strips it (whitelist), and the
      // controller hardcodes 'SERVER' anyway.
      const dtoWithExtra = { ...validDto, role: 'MANAGER' } as any;

      await controller.create(restaurantId, dtoWithExtra, req(callerManager), callerManager);

      // Profile upsert used role: 'SERVER'
      const profileCall = mockUserClient.upsert.mock.calls.find((c: any) =>
        c[0] && c[0].id === 'new-server-id',
      );
      expect(profileCall[0].role).toBe('SERVER');

      // Membership inserted with role: 'SERVER'
      const memberCall = mockUserClient.upsert.mock.calls.find((c: any) =>
        c[0] && c[0].restaurant_id === restaurantId,
      );
      expect(memberCall[0].role).toBe('SERVER');
    });
  });

  describe('Password hashing', () => {
    it('should delegate password hashing to Supabase Auth (never plaintext)', async () => {
      mockUserClient.maybeSingle.mockResolvedValueOnce({
        data: { role: 'MANAGER', user_id: callerManager.id },
        error: null,
      });
      mockAdminClient.auth.admin.createUser.mockResolvedValueOnce({
        data: { user: { id: 'new-server-id' } },
        error: null,
      });
      mockUserClient.single.mockResolvedValueOnce({
        data: { id: 'new-server-id', role: 'SERVER' },
        error: null,
      });

      await controller.create(restaurantId, validDto, req(callerManager), callerManager);

      expect(mockAdminClient.auth.admin.createUser).toHaveBeenCalledTimes(1);
      const callArgs = mockAdminClient.auth.admin.createUser.mock.calls[0][0];
      expect(callArgs.password).toBe('StrongP@ssw0rd');
      // The backend never sees a bcrypt hash — Supabase handles it server-side.
      expect(typeof callArgs.password).toBe('string');
      expect(callArgs.password.length).toBeGreaterThan(0);
    });
  });
});
