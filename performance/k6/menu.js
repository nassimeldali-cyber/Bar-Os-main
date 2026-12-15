// k6 — public/anonymous load scenario (menu browsing via Supabase anon RPC).
// Usage: k6 run -e SUPABASE_URL=... -e SUPABASE_ANON_KEY=... performance/k6/menu.js
import http from 'k6/http';
import { check } from 'k6';

const URL = __ENV.SUPABASE_URL;
const KEY = __ENV.SUPABASE_ANON_KEY;

export const options = {
  scenarios: {
    menu_browsing: {
      executor: 'ramping-vus',
      startVUs: 5,
      stages: [
        { duration: '30s', target: 20 },   // Scenario B: busy restaurant
        { duration: '60s', target: 50 },   // Scenario C: high load
        { duration: '30s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<400'],
    http_req_failed: ['rate<0.01'],
  },
};

export default function () {
  const res = http.get(`${URL}/rest/v1/categories?select=id&is_active=eq.true&limit=20`, {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
  });
  check(res, { 'status 200': (r) => r.status === 200 });
}
