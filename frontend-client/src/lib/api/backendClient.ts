/**
 * Typed client for the NestJS backend (backend/).
 *
 * Enabled when VITE_API_BASE_URL (or legacy VITE_API_URL) is set (e.g.
 * http://localhost:3001/api/v1 or the deployed backend URL). When unset,
 * callers keep their existing Supabase/edge-function path — the backend is
 * adopted incrementally.
 *
 * All calls carry the caller's Supabase JWT; the backend verifies it and
 * runs queries under the user's identity so PostgreSQL RLS still applies.
 */
import { supabase } from '../supabaseClient';

const env = (import.meta as any)?.env ?? {};
const BASE_URL: string = env.VITE_API_BASE_URL ?? env.VITE_API_URL ?? 'http://localhost:3001/api/v1';

export const isBackendConfigured = Boolean(env.VITE_API_BASE_URL ?? env.VITE_API_URL);

export class BackendError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const session = await supabase?.auth.getSession();
  const token = session?.data?.session?.access_token;
  const resp = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new BackendError(resp.status, data?.message ?? `Backend error ${resp.status}`);
  }
  return data as T;
}

export const backend = {
  auth: {
    me: () => request('GET', '/auth/me'),
  },
  restaurants: {
    mine: () => request('GET', '/restaurants/mine'),
    get: (id: string) => request('GET', `/restaurants/${id}`),
    update: (id: string, updates: Record<string, unknown>) => request('PATCH', `/restaurants/${id}`, updates),
  },
  staff: {
    create: (restaurantId: string, data: { username: string; fullName: string; email: string; password: string }) =>
      request('POST', `/restaurants/${restaurantId}/staff`, data),
    setStatus: (restaurantId: string, userId: string, isActive: boolean) =>
      request('PATCH', `/restaurants/${restaurantId}/staff/${userId}/status`, { is_active: isActive }),
  },
  tables: {
    list: (restaurantId: string, includeInactive = false) =>
      request('GET', `/restaurants/${restaurantId}/tables${includeInactive ? '?includeInactive=true' : ''}`),
    create: (restaurantId: string, data: Record<string, unknown>) =>
      request('POST', `/restaurants/${restaurantId}/tables`, data),
    update: (restaurantId: string, tableId: string, data: Record<string, unknown>) =>
      request('PATCH', `/restaurants/${restaurantId}/tables/${tableId}`, data),
    remove: (restaurantId: string, tableId: string) =>
      request('DELETE', `/restaurants/${restaurantId}/tables/${tableId}`),
    rotateQr: (restaurantId: string, tableId: string) =>
      request('POST', `/restaurants/${restaurantId}/tables/${tableId}/rotate-qr`),
  },
  categories: {
    list: (restaurantId: string) => request('GET', `/restaurants/${restaurantId}/categories`),
    create: (restaurantId: string, data: Record<string, unknown>) =>
      request('POST', `/restaurants/${restaurantId}/categories`, data),
    update: (restaurantId: string, categoryId: string, data: Record<string, unknown>) =>
      request('PATCH', `/restaurants/${restaurantId}/categories/${categoryId}`, data),
    remove: (restaurantId: string, categoryId: string) =>
      request('DELETE', `/restaurants/${restaurantId}/categories/${categoryId}`),
  },
  products: {
    list: (restaurantId: string, availableOnly = false) =>
      request('GET', `/restaurants/${restaurantId}/products${availableOnly ? '?available=true' : ''}`),
    create: (restaurantId: string, data: Record<string, unknown>) =>
      request('POST', `/restaurants/${restaurantId}/products`, data),
    update: (restaurantId: string, productId: string, data: Record<string, unknown>) =>
      request('PATCH', `/restaurants/${restaurantId}/products/${productId}`, data),
    setAvailability: (restaurantId: string, productId: string, available: boolean) =>
      request('PATCH', `/restaurants/${restaurantId}/products/${productId}/availability`, { available }),
    remove: (restaurantId: string, productId: string) =>
      request('DELETE', `/restaurants/${restaurantId}/products/${productId}`),
  },
  sessions: {
    list: (restaurantId: string, status?: string) =>
      request('GET', `/restaurants/${restaurantId}/sessions${status ? `?status=${status}` : ''}`),
    activeForTable: (tableId: string) => request('GET', `/tables/${tableId}/session`),
  },
  orders: {
    list: (restaurantId: string, filters?: { session_id?: string; status?: string }) => {
      const q = new URLSearchParams();
      if (filters?.session_id) q.set('session_id', filters.session_id);
      if (filters?.status) q.set('status', filters.status);
      const qs = q.toString();
      return request('GET', `/restaurants/${restaurantId}/orders${qs ? `?${qs}` : ''}`);
    },
    get: (orderId: string) => request('GET', `/orders/${orderId}`),
    updateStatus: (orderId: string, status: string) => request('PATCH', `/orders/${orderId}/status`, { status }),
    transmit: (orderId: string) => request('POST', `/orders/${orderId}/transmit`),
  },
  payments: {
    confirm: (sessionId: string, method: string, notes?: string) =>
      request('POST', `/table-sessions/${sessionId}/payments`, { method, notes }),
    list: (restaurantId: string, sessionId?: string) =>
      request('GET', `/restaurants/${restaurantId}/payments${sessionId ? `?session_id=${sessionId}` : ''}`),
  },
  serviceRequests: {
    list: (restaurantId: string, status?: string) =>
      request('GET', `/restaurants/${restaurantId}/service-requests${status ? `?status=${status}` : ''}`),
    resolve: (requestId: string) => request('PATCH', `/service-requests/${requestId}/resolve`),
  },
  notifications: {
    list: (restaurantId: string, unreadOnly = false) =>
      request('GET', `/restaurants/${restaurantId}/notifications${unreadOnly ? '?unread=true' : ''}`),
    markRead: (id: string) => request('PATCH', `/notifications/${id}/read`),
    markAllRead: (restaurantId: string) => request('POST', `/restaurants/${restaurantId}/notifications/read-all`),
  },
  dashboard: {
    summary: (restaurantId: string) => request('GET', `/restaurants/${restaurantId}/dashboard`),
  },
  auditLogs: {
    list: (restaurantId: string, limit = 200) => request('GET', `/restaurants/${restaurantId}/audit-logs?limit=${limit}`),
  },
};
