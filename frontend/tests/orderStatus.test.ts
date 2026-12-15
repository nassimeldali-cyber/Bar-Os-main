import { describe, expect, it } from 'vitest';
import { ORDER_STATUS_TRANSITIONS, canTransitionOrderStatus } from '../src/lib/domain/orderStatus';
import type { OrderStatus } from '../src/types/database';

describe('order status state machine', () => {
  it('allows documented forward transitions', () => {
    expect(canTransitionOrderStatus('NEW', 'ACCEPTED')).toBe(true);
    expect(canTransitionOrderStatus('PREPARING', 'READY')).toBe(true);
    expect(canTransitionOrderStatus('READY', 'SERVED')).toBe(true);
  });

  it('rejects skipping states and backward moves', () => {
    expect(canTransitionOrderStatus('NEW', 'SERVED')).toBe(false);
    expect(canTransitionOrderStatus('SERVED', 'PREPARING')).toBe(false);
    expect(canTransitionOrderStatus('CANCELLED', 'NEW')).toBe(false);
  });

  it('treats SERVED and CANCELLED as terminal', () => {
    expect(ORDER_STATUS_TRANSITIONS.SERVED).toHaveLength(0);
    expect(ORDER_STATUS_TRANSITIONS.CANCELLED).toHaveLength(0);
  });

  it('exhaustively covers every OrderStatus key', () => {
    const statuses: OrderStatus[] = ['NEW', 'ACCEPTED', 'TRANSMITTED_TO_POS', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'];
    for (const s of statuses) {
      expect(ORDER_STATUS_TRANSITIONS).toHaveProperty(s);
      for (const target of ORDER_STATUS_TRANSITIONS[s]) {
        expect(canTransitionOrderStatus(s, target)).toBe(true);
      }
    }
  });
});
