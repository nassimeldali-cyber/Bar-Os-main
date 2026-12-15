// k6 — progressive stress test until limits (Scenario D).
// Doubles VUs every stage; watch http_req_failed + http_req_duration thresholds.
// Usage: k6 run -e API_URL=... -e SUPABASE_URL=... -e SUPABASE_ANON_KEY=... performance/k6/stress-test.js
import http from 'k6/http';
import { check } from 'k6';

const URL = __ENV.SUPABASE_URL;
const KEY = __ENV.SUPABASE_ANON_KEY;

export const options = {
  scenarios: {
    stress: {
      executor: 'ramping-vus',
      startVUs: 10,
      stages: [
        { duration: '30s', target: 25 },
        { duration: '30s', target: 50 },
        { duration: '30s', target: 100 },
        { duration: '30s', target: 200 },
        { duration: '30s', target: 0 },
      ],
    },
  },
  // Loose thresholds — this test FINDS the limit, it doesn't assert it.
  thresholds: {
    http_req_duration: ['p(95)<2000'],
    http_req_failed: ['rate<0.10'],
  },
};

export default function () {
  const res = http.get(`${URL}/rest/v1/categories?select=id&limit=20`, {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
  });
  check(res, { 'responds': (r) => r.status > 0 });
}
