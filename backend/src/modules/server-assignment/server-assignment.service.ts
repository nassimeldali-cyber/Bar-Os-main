import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../../database/supabase.service';
import { unwrapRpc } from '../../common/supabase.helpers';

@Injectable()
export class ServerAssignmentService {
  constructor(private readonly supabase: SupabaseService) {}

  /** Trigger automatic assignment for a request (manager-initiated retry). */
  async assign(restaurantId: string, requestId: string, token?: string) {
    const sb = this.supabase.userClient(token);
    return unwrapRpc(
      await sb.rpc('ssm_assign_request', {
        p_request_id: requestId,
        p_max_active_assignments: 5,
        p_timeout_seconds: 240,
        p_system_call: false,
      }),
    );
  }

  /** Acknowledge an active assignment (server or manager). */
  async acknowledge(assignmentId: string, token?: string) {
    const sb = this.supabase.userClient(token);
    return unwrapRpc(await sb.rpc('ssm_acknowledge_assignment', { p_assignment_id: assignmentId }));
  }

  /** Complete an assignment and resolve the request. */
  async complete(assignmentId: string, token?: string) {
    const sb = this.supabase.userClient(token);
    return unwrapRpc(await sb.rpc('ssm_complete_assignment', { p_assignment_id: assignmentId }));
  }

  /** Reassign a request whose assignment expired or is missing. */
  async reassign(restaurantId: string, requestId: string, token?: string) {
    const sb = this.supabase.userClient(token);
    return unwrapRpc(
      await sb.rpc('ssm_reassign_request', {
        p_request_id: requestId,
        p_max_active_assignments: 5,
        p_timeout_seconds: 240,
      }),
    );
  }

  /** Process all expired assignments (service-role only). */
  async processTimeouts() {
    const sb = this.supabase.adminClient();
    return unwrapRpc(await sb.rpc('ssm_process_timeouts', { p_max_active_assignments: 5, p_timeout_seconds: 240 }));
  }

  /** List assignments for a restaurant, optionally filtered by request. */
  async list(restaurantId: string, requestId?: string, token?: string) {
    const sb = this.supabase.userClient(token);
    let q = sb
      .from('server_request_assignments')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .order('assigned_at', { ascending: false })
      .limit(100);
    if (requestId) q = q.eq('service_request_id', requestId);
    return (await q).data ?? [];
  }
}