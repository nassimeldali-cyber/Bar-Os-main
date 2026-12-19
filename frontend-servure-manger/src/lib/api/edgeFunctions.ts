/**
 * Edge Function client — thin, typed wrappers around Supabase Edge
 * Functions (the trusted server-side layer: Upstash cache + rate limiting).
 *
 * Every call degrades gracefully: if the function is not deployed or fails,
 * callers fall back to the direct Supabase RPC/table path. Edge Functions
 * are NEVER authoritative — PostgreSQL RPCs remain the source of truth.
 */
import { supabase } from '../supabaseClient';

export interface EdgeResult<T = any> {
  ok: boolean;
  /** True when the function itself was unreachable (fallback allowed). */
  unavailable: boolean;
  status?: number;
  data?: T;
  error?: string;
}

async function invoke<T = any>(fn: string, body: Record<string, unknown>): Promise<EdgeResult<T>> {
  if (!supabase) return { ok: false, unavailable: true };
  try {
    const { data, error } = await supabase.functions.invoke(fn, { body });
    if (error) {
      // FunctionsHttpError / FunctionsRelayError / not-found all land here.
      const ctx = (error as any)?.context;
      const status = ctx?.status ?? (error as any)?.status;
      return { ok: false, unavailable: true, status, error: error.message };
    }
    if (data && typeof data === 'object' && 'error' in (data as any)) {
      return { ok: false, unavailable: false, status: 400, data: data as T, error: (data as any).error };
    }
    return { ok: true, unavailable: false, data: data as T };
  } catch (err: any) {
    return { ok: false, unavailable: true, error: err?.message };
  }
}

/** Cached QR table context (static menu cached in Redis, session/orders fresh). */
export function fetchQrContext(qrToken: string): Promise<EdgeResult> {
  return invoke('qr-context', { qr_token: qrToken });
}

export type QrAction = 'order' | 'service' | 'bill';

export function mutateQr(action: QrAction, payload: Record<string, unknown>): Promise<EdgeResult> {
  return invoke('qr-mutate', { action, ...payload });
}

/** Best-effort menu cache invalidation after staff menu writes (manager JWT). */
export async function invalidateMenuCache(restaurantId: string): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.functions.invoke('menu-invalidate', { body: { restaurant_id: restaurantId } });
  } catch {
    // Best-effort: the 120s cache TTL is the safety backstop.
  }
}
