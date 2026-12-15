// k6 — authenticated staff scenario template.
// Requires env: API_URL, SUPABASE_ANON_KEY, TEST_EMAIL, TEST_PASSWORD
// (credentials via env only — never committed).
import http from 'k6/http';
import { check, group } from 'k6';
import { SupabaseClient } from 'https://jslib.k6.io/supabase/0.0.7/index.js';

const API = __ENV.API_URL; // e.g. http://localhost:3001/api/v1

export const options = {
  scenarios: {
    staff_load: {
      executor: 'ramping-vus',
      startVUs: 5,
      stages: [
        { duration: '30s', target: 20 },
        { duration: '60s', target: 50 },
        { duration: '30s', target: 0 },
      ],
    },
  },
  thresholds: { http_req_duration: ['p(95)<500'], http_req_failed: ['rate<0.01'] },
};

export function setup() {
  const client = new SupabaseClient(__ENV.SUPABASE_URL, __ENV.SUPABASE_ANON_KEY);
  const { error } = client.auth.signInWithPassword({ email: __ENV.TEST_EMAIL, password: __ENV.TEST_PASSWORD });
  if (error) throw new Error('login failed: ' + error.message);
  const { data } = client.auth.getSession();
  return { token: data.session.access_token, restaurantId: __ENV.TEST_RESTAURANT_ID };
}

export default function (data) {
  const headers = { headers: { Authorization: `Bearer ${data.token}` } };
  group('dashboard', () => {
    const res = http.get(`${API}/restaurants/${data.restaurantId}/dashboard`, headers);
    check(res, { 'dashboard 200': (r) => r.status === 200 });
  });
  group('orders', () => {
    const res = http.get(`${API}/restaurants/${data.restaurantId}/orders`, headers);
    check(res, { 'orders 200': (r) => r.status === 200 });
  });
}
