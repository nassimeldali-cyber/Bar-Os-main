/**
 * Architecture tests — SOLID/refactor + cache/rate-limit contracts.
 * Pure-logic tests runnable in Node (no Supabase/Redis/Deno required).
 */
import { ORDER_STATUS_TRANSITIONS, canTransitionOrderStatus } from './domain/orderStatus';
// import { isValidUuid, qrMenuKey, qrTokenMapKey } from '../../../supabase/functions/_shared/keys'; // Supabase functions deleted
import { metrics } from './observability/logger';
import type { OrderStatus } from '../types/database';

export interface ArchTestResult {
  name: string;
  passed: boolean;
  details: string;
}

const ALL_STATUSES: OrderStatus[] = [
  'NEW', 'ACCEPTED', 'TRANSMITTED_TO_POS', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'
];

export async function runArchTests(): Promise<{ total: number; passed: number; failed: number; results: ArchTestResult[] }> {
  const results: ArchTestResult[] = [];
  const t = (name: string, fn: () => string | void) => {
    try {
      const d = fn();
      results.push({ name, passed: true, details: d || 'OK' });
    } catch (e: any) {
      results.push({ name, passed: false, details: e?.message || String(e) });
    }
  };
  const assert = (cond: boolean, msg: string) => { if (!cond) throw new Error(msg); };

  // --- Order status state machine ---
  t('orderStatus: all enum statuses covered by transition map', () => {
    for (const s of ALL_STATUSES) assert(s in ORDER_STATUS_TRANSITIONS, `missing ${s}`);
  });
  t('orderStatus: transitions only target valid statuses', () => {
    for (const [from, tos] of Object.entries(ORDER_STATUS_TRANSITIONS)) {
      for (const to of tos) assert(ALL_STATUSES.includes(to), `${from} -> invalid ${to}`);
    }
  });
  t('orderStatus: no self-transitions or resurrecting terminals', () => {
    for (const [from, tos] of Object.entries(ORDER_STATUS_TRANSITIONS)) {
      assert(!tos.includes(from as OrderStatus), `${from} -> self`);
      if (from === 'SERVED' || from === 'CANCELLED') assert(tos.length === 0, `${from} must be terminal`);
    }
  });
  t('orderStatus: happy path NEW->ACCEPTED->PREPARING->READY->SERVED', () => {
    assert(canTransitionOrderStatus('NEW', 'ACCEPTED'), 'NEW->ACCEPTED');
    assert(canTransitionOrderStatus('ACCEPTED', 'PREPARING'), 'ACCEPTED->PREPARING');
    assert(canTransitionOrderStatus('PREPARING', 'READY'), 'PREPARING->READY');
    assert(canTransitionOrderStatus('READY', 'SERVED'), 'READY->SERVED');
  });
  t('orderStatus: invalid jumps rejected (NEW->SERVED, SERVED->NEW)', () => {
    assert(!canTransitionOrderStatus('NEW', 'SERVED'), 'NEW->SERVED must fail');
    assert(!canTransitionOrderStatus('SERVED', 'NEW'), 'SERVED->NEW must fail');
    assert(!canTransitionOrderStatus('CANCELLED', 'PREPARING'), 'CANCELLED->PREPARING must fail');
  });

  // --- Cache key tenant safety ---
  // t('cacheKeys: menu key is restaurant-scoped', () => {
  //   assert(qrMenuKey('rest-a') !== qrMenuKey('rest-b'), 'cross-tenant collision');
  //   assert(qrMenuKey('rest-a').includes('rest-a'), 'missing tenant id');
  // });
  // t('cacheKeys: token map key is token-scoped', () => {
  //   assert(qrTokenMapKey('tok1') !== qrTokenMapKey('tok2'), 'token collision');
  // });
  // t('cacheKeys: invalidation key round-trips with read key', () => {
  //   // menu-invalidate deletes qrMenuKey(restaurantId); qr-context reads the same.
  //   assert(qrMenuKey('r1') === qrMenuKey('r1'), 'key mismatch');
  // });
  // t('cacheKeys: no global/shared menu key exists', () => {
  //   assert(!qrMenuKey('x').includes('menu:all'), 'global key detected');
  // });

  // --- UUID validation (edge function contract) ---
  // t('uuid: valid v4 accepted, garbage rejected', () => {
  //   assert(isValidUuid('123e4567-e89b-42d3-a456-426614174000'), 'valid uuid rejected');
  //   assert(!isValidUuid('not-a-uuid'), 'invalid accepted');
  //   assert(!isValidUuid('123e4567-e89b-42d3-a456'), 'truncated accepted');
  //   assert(!isValidUuid(42 as any), 'non-string accepted');
  // });

  // --- Metrics ---
  t('metrics: counters and timings recorded', () => {
    metrics.inc('arch.test');
    metrics.observe('arch.test.op', 5);
    const snap = metrics.snapshot() as any;
    assert(snap.counters['arch.test'] >= 1, 'counter missing');
    assert(snap.timings['arch.test.op'].count >= 1, 'timing missing');
  });

  const passed = results.filter((r) => r.passed).length;
  return { total: results.length, passed, failed: results.length - passed, results };
}
