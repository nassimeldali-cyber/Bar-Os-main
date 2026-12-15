// Live Supabase smoke test — reads credentials from .env / .env.demo-credentials.
// Run: node scripts/live-smoke.mjs
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

function loadEnv(file) {
  const out = {};
  try {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([A-Z_]+)=(.*)$/);
      if (m) out[m[1]] = m[2].trim().replace(/^"|"$/g, '');
    }
  } catch {}
  return out;
}

const env = { ...loadEnv('.env'), ...loadEnv('.env.demo-credentials') };
const url = env.VITE_SUPABASE_URL;
const anon = env.VITE_SUPABASE_ANON_KEY;
if (!url || !anon) { console.error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY'); process.exit(1); }

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

const sb = createClient(url, anon, { auth: { persistSession: false } });

// 1. Anonymous: public menu RPC context requires qr token; check categories/products anon SELECT
{
  const { data, error } = await sb.from('categories').select('id').limit(1);
  check('anon SELECT categories (public menu)', !error, error?.message);
}

// 2. Sign in as SERVER and check restaurants SELECT (new policy)
async function signin(email, password) {
  const c = createClient(url, anon, { auth: { persistSession: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  return { client: c, error, user: data?.user };
}

const server = await signin(env.SERVER_KARIM_EMAIL, env.SERVER_KARIM_PASSWORD);
check('SERVER login (Karim)', !server.error, server.error?.message);
if (!server.error) {
  const { data: rests, error: rErr } = await server.client.from('restaurants').select('id,name');
  check('SERVER SELECT restaurants (staff policy)', !rErr && (rests?.length ?? 0) > 0,
    rErr ? rErr.message : `${rests?.length} restaurant(s)`);

  const { data: ru, error: ruErr } = await server.client
    .from('restaurant_users').select('restaurant_id,role').eq('user_id', server.user.id);
  check('SERVER SELECT own restaurant_users', !ruErr, ruErr?.message);
  const restId = ru?.[0]?.restaurant_id;

  if (restId) {
    const { data: orders, error: oErr } = await server.client
      .from('orders').select('id').eq('restaurant_id', restId).limit(1);
    check('SERVER SELECT orders scoped', !oErr, oErr?.message);

    const { data: pays, error: pErr } = await server.client
      .from('payments').select('id').eq('restaurant_id', restId).limit(1);
    check('SERVER SELECT payments scoped', !pErr, pErr?.message);

    // Attempt invalid transition RPC if an order exists — skip mutation, just check function exists
    const { error: rpcErr } = await server.client.rpc('staff_update_order_status', {
      p_order_id: '00000000-0000-0000-0000-000000000000', p_status: 'SERVED'
    });
    check('staff_update_order_status RPC reachable', !rpcErr || /not found|invalid/i.test(rpcErr.message || ''), rpcErr?.message);
  }
}

// 3. Manager login
const mgr = await signin(env.MANAGER_EMAIL, env.MANAGER_PASSWORD);
check('MANAGER login', !mgr.error, mgr.error?.message);
if (!mgr.error) {
  const { data: rests, error } = await mgr.client.from('restaurants').select('id,name');
  check('MANAGER SELECT restaurants', !error && (rests?.length ?? 0) > 0, error?.message);
}

// 4. Schema verification via service role (local diagnostics only — never shipped to browser)
{
  const svc = env.SUPABASE_SERVICE_ROLE_KEY;
  if (svc) {
    const admin = createClient(url, svc, { auth: { persistSession: false } });
    const { error: colErr } = await admin.from('orders').select('idempotency_key').limit(1);
    check('orders.idempotency_key column exists', !colErr, colErr?.message);

    // sequences aren't exposed via PostgREST; verify function exists by calling
    // with invalid args (expect validation error, not 'function does not exist')
    const { error: fnErr } = await admin.rpc('staff_update_order_status', {
      p_order_id: '00000000-0000-0000-0000-000000000000', p_status: 'BOGUS'
    });
    check('staff_update_order_status exists & validates', !!fnErr && !/could not find|does not exist/i.test(fnErr.message), fnErr?.message);

    const { data: users, error: uErr } = await admin.auth.admin.listUsers({ perPage: 50 });
    check('auth.users listable (service role)', !uErr, uErr?.message);
    if (users) {
      const emails = users.users.map((u) => u.email);
      console.log('   auth users:', emails.length ? emails.join(', ') : '(none)');
    }
  } else {
    check('service role key present for schema check', false, 'SUPABASE_SERVICE_ROLE_KEY missing');
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
