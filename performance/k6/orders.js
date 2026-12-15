// k6 — QR order submission stress (public endpoint via edge function or RPC).
// Requires a VALID qr_token — obtain from a test table, pass via env QR_TOKEN.
// Usage: k6 run -e QR_TOKEN=... -e SUPABASE_URL=... -e SUPABASE_ANON_KEY=... performance/k6/orders.js
import http from 'k6/http';
import { check } from 'k6';

const URL = __ENV.SUPABASE_URL;
const KEY = __ENV.SUPABASE_ANON_KEY;
const QR = __ENV.QR_TOKEN;

export const options = {
  scenarios: {
    order_burst: {
      executor: 'constant-arrival-rate',
      rate: 10,          // 10 orders/sec sustained
      timeUnit: '1s',
      duration: '2m',
      preAllocatedVUs: 20,
      maxVUs: 100,
    },
  },
  thresholds: { http_req_duration: ['p(95)<800'], http_req_failed: ['rate<0.02'] },
};

export default function () {
  const res = http.post(`${URL}/rest/v1/rpc/place_qr_order`, JSON.stringify({
    p_qr_token: QR,
    p_items: [{ product_id: __ENV.TEST_PRODUCT_ID, quantity: 1 }],
    p_order_id: crypto.randomUUID(),
  }), {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
  });
  // 200/201 = created or idempotent replay; 4xx = business rejection (still "handled")
  check(res, { 'responds': (r) => r.status < 500 });
}
