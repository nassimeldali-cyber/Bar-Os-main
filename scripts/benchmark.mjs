// Performance benchmark — measures REAL latencies against the running
// backend (localhost:3001) and Supabase anon endpoints. No secrets needed.
// Run: node scripts/benchmark.mjs [iterations] [concurrency]
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const env = {};
for (const l of readFileSync('.env', 'utf8').split(/\r?\n/)) {
  const m = l.match(/^([A-Z_]+)="?(.*?)"?\s*$/);
  if (m) env[m[1]] = m[2];
}
const sb = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } });

const ITERS = parseInt(process.argv[2] ?? '50', 10);
const CONC = parseInt(process.argv[3] ?? '5', 10);
const API = process.env.API_URL ?? 'http://localhost:3001/api/v1';

async function bench(name, fn) {
  const times = [];
  let errors = 0;
  for (let i = 0; i < ITERS; i += CONC) {
    const batch = Array.from({ length: Math.min(CONC, ITERS - i) }, async () => {
      const t0 = performance.now();
      try { await fn(); times.push(performance.now() - t0); }
      catch { errors++; }
    });
    await Promise.all(batch);
  }
  times.sort((a, b) => a - b);
  const pct = (p) => times[Math.min(times.length - 1, Math.floor(times.length * p))]?.toFixed(1) ?? '-';
  const avg = times.length ? (times.reduce((a, b) => a + b, 0) / times.length).toFixed(1) : '-';
  console.log(`${name.padEnd(46)} avg=${avg}ms p50=${pct(0.5)} p95=${pct(0.95)} p99=${pct(0.99)} max=${times.at(-1)?.toFixed(0) ?? '-'}ms err=${errors}/${ITERS}`);
  return { name, avg: +avg, p95: +pct(0.95), errors };
}

console.log(`\nBenchmark: ${ITERS} iters, concurrency ${CONC}\n`);
const results = [];
results.push(await bench('GET /api/v1/health (backend, public)', async () => {
  const r = await fetch(`${API}/health`);
  if (!r.ok) throw new Error('http ' + r.status);
}));
results.push(await bench('GET /api/v1/auth/me (401 path)', async () => {
  const r = await fetch(`${API}/auth/me`);
  if (r.status !== 401) throw new Error('expected 401');
}));
results.push(await bench('anon SELECT categories (public menu)', async () => {
  const { error } = await sb.from('categories').select('id').limit(20);
  if (error) throw error;
}));
results.push(await bench('anon rpc get_qr_table_context (bad token)', async () => {
  await sb.rpc('get_qr_table_context', { p_qr_token: '00000000-0000-0000-0000-000000000000' });
}));
results.push(await bench('anon rpc place_qr_order (bad token)', async () => {
  await sb.rpc('place_qr_order', { p_qr_token: '00000000-0000-0000-0000-000000000000', p_items: [{ product_id: '00000000-0000-0000-0000-000000000000', quantity: 1 }] });
}));

console.log('\nDone. NOTE: authenticated staff endpoints require valid credentials — not benchmarked.');
