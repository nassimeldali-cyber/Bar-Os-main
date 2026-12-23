import { Test, TestingModule } from '@nestjs/testing';
import { ServerAssignmentService } from './server-assignment.service';
import { SupabaseService } from '../../database/supabase.service';

describe('ServerAssignmentService', () => {
  let service: ServerAssignmentService;
  const rpc = jest.fn();
  const userClient = jest.fn(() => ({ rpc }));
  const adminClient = jest.fn(() => ({ rpc }));

  beforeEach(async () => {
    rpc.mockReset();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ServerAssignmentService,
        { provide: SupabaseService, useValue: { userClient, adminClient } },
      ],
    }).compile();
    service = module.get(ServerAssignmentService);
  });

  it('assigns with a 240s timeout', async () => {
    rpc.mockResolvedValue({ data: 'assignment-id', error: null });
    const result = await service.assign('r1', 'req1', 'Bearer token');
    expect(result).toBe('assignment-id');
    expect(rpc).toHaveBeenCalledWith('ssm_assign_request', expect.objectContaining({
      p_timeout_seconds: 240,
      p_system_call: false,
    }));
  });

  it('acknowledges an assignment', async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    const result = await service.acknowledge('a1', 'Bearer token');
    expect(result).toBe(true);
    expect(rpc).toHaveBeenCalledWith('ssm_acknowledge_assignment', { p_assignment_id: 'a1' });
  });

  it('completes an assignment', async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    const result = await service.complete('a1', 'Bearer token');
    expect(result).toBe(true);
  });

  it('reassigns with a 240s timeout', async () => {
    rpc.mockResolvedValue({ data: 'new-assignment', error: null });
    const result = await service.reassign('r1', 'req1', 'Bearer token');
    expect(result).toBe('new-assignment');
    expect(rpc).toHaveBeenCalledWith('ssm_reassign_request', expect.objectContaining({
      p_timeout_seconds: 240,
    }));
  });

  it('processes timeouts via the admin client', async () => {
    rpc.mockResolvedValue({ data: 2, error: null });
    const result = await service.processTimeouts();
    expect(result).toBe(2);
    expect(adminClient).toHaveBeenCalled();
  });
});