/**
 * Structured logging + lightweight client-side metrics.
 *
 * Emits single-line JSON objects so logs can be aggregated/shipped later.
 * Never log secrets, tokens, passwords or PII beyond what the domain needs.
 * Metrics are in-memory per tab (useful for the diagnostics panel and for
 * correlating SYNC_ERROR rates during a session).
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function minLevel(): number {
  const env = (import.meta as any)?.env?.VITE_LOG_LEVEL as string | undefined;
  return LEVEL_ORDER[(env as LogLevel) ?? 'warn'] ?? LEVEL_ORDER.warn;
}

export function log(level: LogLevel, msg: string, fields: Record<string, unknown> = {}): void {
  if (LEVEL_ORDER[level] < minLevel()) return;
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...fields });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

// ---------------------------------------------------------------------------
// Metrics (per-tab counters; exposed for diagnostics)
// ---------------------------------------------------------------------------

const counters = new Map<string, number>();
const timings = new Map<string, { count: number; totalMs: number; maxMs: number }>();

export const metrics = {
  inc(name: string, by = 1): void {
    counters.set(name, (counters.get(name) ?? 0) + by);
  },
  observe(name: string, durationMs: number): void {
    const t = timings.get(name) ?? { count: 0, totalMs: 0, maxMs: 0 };
    t.count += 1;
    t.totalMs += durationMs;
    t.maxMs = Math.max(t.maxMs, durationMs);
    timings.set(name, t);
  },
  snapshot(): Record<string, unknown> {
    const out: Record<string, unknown> = { counters: Object.fromEntries(counters) };
    const tOut: Record<string, unknown> = {};
    timings.forEach((v, k) => {
      tOut[k] = { ...v, avgMs: v.count ? Math.round(v.totalMs / v.count) : 0 };
    });
    out.timings = tOut;
    return out;
  },
};

/** Wraps an async op with timing + error metrics. */
export async function timed<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const t0 = performance.now();
  try {
    const res = await fn();
    metrics.observe(name, performance.now() - t0);
    return res;
  } catch (err) {
    metrics.inc(`${name}.error`);
    metrics.observe(name, performance.now() - t0);
    throw err;
  }
}
