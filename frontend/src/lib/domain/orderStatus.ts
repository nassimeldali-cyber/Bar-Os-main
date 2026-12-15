/**
 * Domain: order status state machine.
 *
 * Single source of truth for VALID order status transitions on the client.
 * The staff_update_order_status RPC enforces the same map server-side —
 * keep both in sync (see supabase/migrations/20261215000001).
 */
import { OrderStatus } from '../../types/database';

export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  NEW: ['ACCEPTED', 'TRANSMITTED_TO_POS', 'PREPARING', 'CANCELLED'],
  ACCEPTED: ['TRANSMITTED_TO_POS', 'PREPARING', 'READY', 'CANCELLED'],
  TRANSMITTED_TO_POS: ['PREPARING', 'READY', 'CANCELLED'],
  PREPARING: ['READY', 'SERVED', 'CANCELLED'],
  READY: ['SERVED', 'CANCELLED'],
  SERVED: [],
  CANCELLED: []
};

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  return (ORDER_STATUS_TRANSITIONS[from] ?? []).includes(to);
}
