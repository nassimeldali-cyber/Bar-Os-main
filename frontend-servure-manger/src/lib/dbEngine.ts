/**
 * Database Engine - BarLounge SaaS
 * Provides relational persistence, atomic business operations,
 * strict constraint enforcement, audit logging, and realtime dispatching.
 *
 * - Demo mode (!isSupabaseConfigured): deterministic in-memory state with
 *   optional browser localStorage persistence.
 * - Live mode (isSupabaseConfigured): hydrates from Supabase, dispatches scoped
 *   PostgreSQL mutations/RPCs with explicit error checking, and subscribes to
 *   Supabase Realtime postgres_changes.
 */

import {
  Restaurant,
  Profile,
  RestaurantUser,
  TableItem,
  TableSession,
  Category,
  Product,
  Order,
  OrderItem,
  Payment,
  ServiceRequest,
  AppNotification,
  AuditLog,
  ServerTableAssignment,
  OrderStatus,
  PaymentMethod,
  ServiceRequestType,
  UserRole
} from '../types/database';
import { supabase, isSupabaseConfigured } from './supabaseClient';
import { fetchQrContext, mutateQr, invalidateMenuCache } from './api/edgeFunctions';
import { canTransitionOrderStatus } from './domain/orderStatus';
import { log, metrics, timed } from './observability/logger';
import { SEED_STATE } from './seedData';

const SYNC_CHANNEL_NAME = 'barlounge_sync_channel';
const DEMO_STORAGE_KEY = 'barlounge_demo_state_v1';

/**
 * Generates an RFC 4122 v4 UUID compatible with PostgreSQL UUID columns.
 */
export function generateUUID(): string {
  const cryptoObj = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Realtime event emitter
export type RealtimeEventType =
  | 'ORDER_CREATED'
  | 'ORDER_UPDATED'
  | 'SESSION_UPDATED'
  | 'BILL_REQUESTED'
  | 'PAYMENT_PROCESSED'
  | 'SERVICE_REQUESTED'
  | 'NOTIFICATION_CREATED'
  | 'TABLE_STATUS_CHANGED'
  | 'MENU_UPDATED'
  | 'SYNC_ERROR';

export interface RealtimeEventPayload {
  type: RealtimeEventType;
  data: any;
  timestamp: string;
}

type RealtimeListener = (event: RealtimeEventPayload) => void;
const listeners: Set<RealtimeListener> = new Set();

let broadcastChannel: BroadcastChannel | null = null;
if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
  broadcastChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
  broadcastChannel.onmessage = (msgEvent) => {
    if (msgEvent.data && msgEvent.data.type) {
      listeners.forEach((listener) => {
        try {
          listener(msgEvent.data);
        } catch (e) {
          console.error('Error in listener', e);
        }
      });
    }
  };
}

export function subscribeToRealtime(listener: RealtimeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function broadcastEvent(type: RealtimeEventType, data: any) {
  const payload: RealtimeEventPayload = {
    type,
    data,
    timestamp: new Date().toISOString()
  };

  listeners.forEach((l) => {
    try {
      l(payload);
    } catch (e) {
      console.error(e);
    }
  });

  if (broadcastChannel) {
    try {
      broadcastChannel.postMessage(payload);
    } catch (e) {
      console.error(e);
    }
  }
}

export interface DbState {
  restaurants: Restaurant[];
  profiles: Profile[];
  restaurantUsers: RestaurantUser[];
  tables: TableItem[];
  tableSessions: TableSession[];
  serverAssignments: ServerTableAssignment[];
  categories: Category[];
  products: Product[];
  orders: Order[];
  orderItems: OrderItem[];
  payments: Payment[];
  serviceRequests: ServiceRequest[];
  notifications: AppNotification[];
  auditLogs: AuditLog[];
  counters: {
    orderSeq: number;
    sessionSeq: number;
  };
}

export const EMPTY_STATE: DbState = SEED_STATE;

/**
 * Empty state used in live (Supabase) mode. The seed dataset must NEVER be
 * used as a fallback when Supabase is configured — data comes exclusively
 * from refreshStateFromSupabase()/hydrateQrTable().
 */
const LIVE_EMPTY_STATE: DbState = {
  restaurants: [],
  profiles: [],
  restaurantUsers: [],
  tables: [],
  tableSessions: [],
  serverAssignments: [],
  categories: [],
  products: [],
  orders: [],
  orderItems: [],
  payments: [],
  serviceRequests: [],
  notifications: [],
  auditLogs: [],
  counters: { orderSeq: 1, sessionSeq: 1 }
};

function cloneSeedState(): DbState {
  return JSON.parse(JSON.stringify(EMPTY_STATE));
}

function cloneLiveEmptyState(): DbState {
  return JSON.parse(JSON.stringify(LIVE_EMPTY_STATE));
}

class DatabaseEngine {
  private state: DbState;
  private currentRestaurantId: string | null = null;
  private currentQrToken: string | null = null;
  private realtimeChannels: any[] = [];
  private realtimeScope: string | null = null;
  private testMode = false;
  private isRefreshing = false;

  constructor() {
    this.state = this.loadState();
    this.syncRealtimeScope();
    void this.tryHydrateFromSupabase();
  }

  private loadState(): DbState {
    if (isSupabaseConfigured) {
      // Live mode: never fall back to demo seed data. State is hydrated
      // exclusively from Supabase after authentication / QR token resolution.
      return cloneLiveEmptyState();
    }
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as DbState;
          if (parsed && Array.isArray(parsed.restaurants) && Array.isArray(parsed.tables)) {
            return parsed;
          }
        }
      } catch (e) {
        console.warn('[Demo] Failed to read localStorage state, falling back to seed', e);
      }
    }
    return cloneSeedState();
  }

  private saveDemoLocalState() {
    if (
      !isSupabaseConfigured &&
      !this.testMode &&
      typeof window !== 'undefined' &&
      typeof window.localStorage !== 'undefined'
    ) {
      try {
        window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(this.state));
      } catch (e) {
        console.warn('[Demo] Failed to persist localStorage state', e);
      }
    }
  }

  private isRemoteActive(): boolean {
    return Boolean(isSupabaseConfigured && supabase && !this.testMode);
  }

  /**
   * Executes a targeted Supabase operation and checks `{ error }` explicitly
   * (Supabase JS resolves rather than throws on PostgREST/RLS errors).
   */
  private runRemote(label: string, task: () => PromiseLike<{ data?: any; error: any }>): void {
    if (!this.isRemoteActive()) return;
    const t0 = performance.now();
    Promise.resolve()
      .then(() => timed(`remote.${label}`, () => Promise.resolve(task())))
      .then(({ error }) => {
        metrics.observe(`remote.${label}.wall`, performance.now() - t0);
        if (error) {
          metrics.inc('remote.error');
          log('error', 'remote.op_failed', { label, error: error.message || String(error) });
          broadcastEvent('SYNC_ERROR', {
            label,
            message: error.message || 'Erreur de synchronisation Supabase'
          });
        } else {
          metrics.inc('remote.ok');
        }
      })
      .catch((err) => {
        metrics.inc('remote.error');
        log('error', 'remote.op_threw', { label, error: err?.message || String(err) });
        broadcastEvent('SYNC_ERROR', {
          label,
          message: err?.message || 'Erreur de synchronisation Supabase'
        });
      });
  }

  /**
   * runRemote variant for menu-affecting writes: after a successful remote
   * write, best-effort invalidates the qr-context menu cache (Upstash) so
   * customers see price/availability changes without waiting for TTL.
   */
  private runRemoteMenu(
    label: string,
    restaurantId: string,
    task: () => PromiseLike<{ data?: any; error: any }>
  ): void {
    this.runRemote(label, async () => {
      const res = await task();
      if (!res?.error) void invalidateMenuCache(restaurantId);
      return res;
    });
  }

  private unwrapResult<T>(
    result: PromiseSettledResult<{ data: T | null; error: any }>,
    label: string
  ): { ok: boolean; data: T | null } {
    if (result.status === 'rejected') {
      console.warn(`[Supabase] Query "${label}" rejected:`, result.reason);
      return { ok: false, data: null };
    }
    const { data, error } = result.value;
    if (error) {
      // Expected when anonymous client reads staff-only tables under strict RLS
      console.debug(`[Supabase] Query "${label}" restricted or errored:`, error.message);
      return { ok: false, data: null };
    }
    return { ok: true, data };
  }

  private async tryHydrateFromSupabase(): Promise<void> {
    if (!this.isRemoteActive() || typeof window === 'undefined') return;
    await this.refreshStateFromSupabase();
  }

  /**
   * Hydrates a QR client's scoped view via the token-validated SECURITY DEFINER RPC.
   * Safe for unauthenticated guests even when direct anon SELECT on tables/sessions/orders is denied.
   */
  public async hydrateQrTable(qrToken: string, emitBroadcast = true): Promise<boolean> {
    if (!this.isRemoteActive() || !qrToken) return false;
    this.currentQrToken = qrToken;
    try {
      // Preferred path: qr-context Edge Function serves the static menu from
      // Upstash Redis and always fetches session/orders fresh. Falls back to
      // the direct RPC when the function is not deployed or unreachable.
      const edge = await fetchQrContext(qrToken);
      let data: any = null;
      if (edge.ok) {
        data = edge.data;
      } else if (!edge.unavailable) {
        console.warn('[Supabase] qr-context rejected:', edge.error);
        return false;
      }
      if (!data) {
        const { data: rpcData, error } = await supabase!.rpc('get_qr_table_context', {
          p_qr_token: qrToken
        });
        if (error || !rpcData) {
          console.warn('[Supabase] get_qr_table_context failed:', error?.message || 'not found');
          return false;
        }
        data = rpcData;
      }

      const payload = data as {
        restaurant?: Restaurant;
        table?: TableItem;
        session?: TableSession | null;
        orders?: (Order & { items?: OrderItem[] })[];
        categories?: Category[];
        products?: Product[];
      };

      if (payload.restaurant) {
        this.currentRestaurantId = payload.restaurant.id;
        this.upsertLocalItem(this.state.restaurants, payload.restaurant);
        this.syncRealtimeScope();
      }

      if (payload.table) {
        this.upsertLocalItem(this.state.tables, payload.table);
      }

      if (Array.isArray(payload.categories)) {
        const restId = payload.restaurant?.id;
        if (restId) {
          this.state.categories = this.state.categories.filter((c) => c.restaurant_id !== restId);
        }
        this.state.categories.push(...payload.categories);
      }

      if (Array.isArray(payload.products)) {
        const restId = payload.restaurant?.id;
        if (restId) {
          this.state.products = this.state.products.filter((p) => p.restaurant_id !== restId);
        }
        this.state.products.push(...payload.products);
      }

      if (payload.table) {
        // Clear stale active session for this table before applying authoritative server state
        this.state.tableSessions = this.state.tableSessions.filter(
          (s) =>
            !(
              s.table_id === payload.table!.id &&
              ['OPEN', 'ADDITION_REQUESTED', 'PAYMENT_PENDING'].includes(s.status)
            )
        );
        if (payload.session) {
          this.upsertLocalItem(this.state.tableSessions, payload.session);
        }
      }

      if (payload.session && Array.isArray(payload.orders)) {
        const sessOrderIds = new Set(payload.orders.map((o) => o.id));
        this.state.orders = this.state.orders.filter(
          (o) => o.session_id !== payload.session!.id && !sessOrderIds.has(o.id)
        );
        this.state.orderItems = this.state.orderItems.filter((it) => !sessOrderIds.has(it.order_id));

        for (const ord of payload.orders) {
          const { items, ...orderRow } = ord;
          this.state.orders.push(orderRow as Order);
          if (Array.isArray(items)) {
            this.state.orderItems.push(...items);
          }
        }
      }

      if (emitBroadcast) {
        broadcastEvent('SESSION_UPDATED', payload.session || {});
        broadcastEvent('TABLE_STATUS_CHANGED', payload.table || {});
        broadcastEvent('MENU_UPDATED', {});
      }
      return true;
    } catch (e) {
      console.warn('[Supabase] hydrateQrTable failed:', e);
      return false;
    }
  }

  private upsertLocalItem<T extends { id: string }>(collection: T[], item: T) {
    const idx = collection.findIndex((x) => x.id === item.id);
    if (idx >= 0) {
      collection[idx] = item;
    } else {
      collection.push(item);
    }
  }

  /**
   * (Re)creates realtime channels scoped to the active restaurant.
   * SECURITY: subscriptions are FILTERED by restaurant_id — without this,
   * every connected client would receive postgres_changes payloads for ALL
   * tenants (cross-restaurant data exposure via realtime).
   */
  private syncRealtimeScope(): void {
    if (!isSupabaseConfigured || !supabase) return;
    const scope = this.currentRestaurantId || this.getRestaurantId();
    if (scope === this.realtimeScope) return;
    this.realtimeScope = scope;
    this.realtimeChannels.forEach((ch) => {
      try {
        void supabase!.removeChannel(ch);
      } catch {}
    });
    this.realtimeChannels = [];
    if (!scope) return;
    this.setupSupabaseRealtime(scope);
  }

  private setupSupabaseRealtime(scope: string): void {
    if (!isSupabaseConfigured || !supabase) return;

    const tableMap: Record<string, RealtimeEventType> = {
      restaurants: 'MENU_UPDATED',
      table_sessions: 'SESSION_UPDATED',
      orders: 'ORDER_UPDATED',
      order_items: 'ORDER_UPDATED',
      payments: 'PAYMENT_PROCESSED',
      service_requests: 'SERVICE_REQUESTED',
      notifications: 'NOTIFICATION_CREATED',
      tables: 'TABLE_STATUS_CHANGED',
      categories: 'MENU_UPDATED',
      products: 'MENU_UPDATED',
    };

    Object.entries(tableMap).forEach(([tbl, eventType]) => {
      const channel = supabase!
        .channel(`public:${tbl}:${scope}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: tbl,
            // restaurants is keyed by id; every other table has restaurant_id.
            filter: tbl === 'restaurants' ? `id=eq.${scope}` : `restaurant_id=eq.${scope}`,
          },
          async (payload) => {
          const sessionRes = await supabase!.auth.getSession();
          if (sessionRes.data?.session) {
            await this.refreshStateFromSupabase();
          } else if (this.currentQrToken) {
            await this.hydrateQrTable(this.currentQrToken, false);
          } else {
            await this.refreshStateFromSupabase();
          }

          // Derive a semantic event type so remote devices get the same
          // banners/sounds as the originating client.
          const evt = (payload as any).eventType as string | undefined;
          const newRow = (payload as any).new as Record<string, unknown> | undefined;
          let effective: RealtimeEventType = eventType;
          if (tbl === 'orders' && evt === 'INSERT') effective = 'ORDER_CREATED';
          else if (tbl === 'service_requests' && evt === 'INSERT') effective = 'SERVICE_REQUESTED';
          else if (tbl === 'payments' && evt === 'INSERT') effective = 'PAYMENT_PROCESSED';
          else if (tbl === 'notifications' && evt === 'INSERT') effective = 'NOTIFICATION_CREATED';
          else if (tbl === 'table_sessions' && evt !== 'DELETE' && newRow?.status === 'ADDITION_REQUESTED') effective = 'BILL_REQUESTED';

          broadcastEvent(effective, newRow || payload);
        })
        .subscribe();
      this.realtimeChannels.push(channel);
    });
  }

  public async refreshStateFromSupabase(): Promise<void> {
    if (!this.isRemoteActive() || this.isRefreshing) return;
    const restId = this.currentRestaurantId || this.state.restaurants[0]?.id;
    if (!restId) return;

    this.isRefreshing = true;
    try {
      const { data: sessionData } = await supabase!.auth.getSession();
      if (!sessionData?.session) {
        // Unauthenticated QR clients hydrate via get_qr_table_context(qrToken) RPC
        // rather than querying RLS-protected staff tables directly.
        return;
      }

      const results = await Promise.allSettled([
        supabase!.from('restaurants').select('*').eq('id', restId),
        supabase!.from('tables').select('*').eq('restaurant_id', restId),
        supabase!.from('table_sessions').select('*').eq('restaurant_id', restId),
        supabase!.from('orders').select('*').eq('restaurant_id', restId),
        supabase!.from('payments').select('*').eq('restaurant_id', restId),
        supabase!.from('service_requests').select('*').eq('restaurant_id', restId),
        supabase!.from('notifications').select('*').eq('restaurant_id', restId),
        supabase!.from('categories').select('*').eq('restaurant_id', restId),
        supabase!.from('products').select('*').eq('restaurant_id', restId),
        supabase!.from('restaurant_users').select('*').eq('restaurant_id', restId),
        supabase!.from('server_table_assignments').select('*').eq('restaurant_id', restId),
        supabase!.from('audit_logs').select('*').eq('restaurant_id', restId).order('created_at', { ascending: false }).limit(200),
      ]);

      const rests = this.unwrapResult<Restaurant[]>(results[0], 'restaurants');
      const tables = this.unwrapResult<TableItem[]>(results[1], 'tables');
      const sessions = this.unwrapResult<TableSession[]>(results[2], 'table_sessions');
      const orders = this.unwrapResult<Order[]>(results[3], 'orders');
      const payments = this.unwrapResult<Payment[]>(results[4], 'payments');
      const serviceReqs = this.unwrapResult<ServiceRequest[]>(results[5], 'service_requests');
      const notifs = this.unwrapResult<AppNotification[]>(results[6], 'notifications');
      const cats = this.unwrapResult<Category[]>(results[7], 'categories');
      const prods = this.unwrapResult<Product[]>(results[8], 'products');
      const restUsers = this.unwrapResult<RestaurantUser[]>(results[9], 'restaurant_users');
      const serverAssigns = this.unwrapResult<ServerTableAssignment[]>(results[10], 'server_table_assignments');
      const auditLogs = this.unwrapResult<AuditLog[]>(results[11], 'audit_logs');

      if (rests.ok && rests.data && rests.data.length > 0) this.state.restaurants = rests.data;
      if (tables.ok && tables.data) this.state.tables = tables.data;
      if (sessions.ok && sessions.data) this.state.tableSessions = sessions.data;
      if (orders.ok && orders.data) {
        this.state.orders = orders.data;
        const orderIds = orders.data.map((o) => o.id);
        if (orderIds.length > 0) {
          const { data: itemsData, error: itemsErr } = await supabase!
            .from('order_items')
            .select('*')
            .in('order_id', orderIds);
          if (!itemsErr && itemsData) {
            this.state.orderItems = itemsData as OrderItem[];
          }
        } else {
          this.state.orderItems = [];
        }
      }
      if (payments.ok && payments.data) this.state.payments = payments.data;
      if (serviceReqs.ok && serviceReqs.data) this.state.serviceRequests = serviceReqs.data;
      if (notifs.ok && notifs.data) this.state.notifications = notifs.data;
      if (cats.ok && cats.data) this.state.categories = cats.data;
      if (prods.ok && prods.data) this.state.products = prods.data;
      if (restUsers.ok && restUsers.data) {
        this.state.restaurantUsers = restUsers.data;
        const userIds = restUsers.data.map((ru) => ru.user_id);
        if (userIds.length > 0) {
          const { data: profData, error: profErr } = await supabase!
            .from('profiles')
            .select('*')
            .in('id', userIds);
          if (!profErr && profData) {
            this.state.profiles = profData as Profile[];
          }
        }
      }
      if (serverAssigns.ok && serverAssigns.data) this.state.serverAssignments = serverAssigns.data;
      if (auditLogs.ok && auditLogs.data) this.state.auditLogs = auditLogs.data;

      // Sync counters above existing sequence numbers so local optimistic numbers stay monotonic
      const maxOrderNum = this.state.orders.reduce((max, o) => {
        const parsed = parseInt(o.order_number, 10);
        return Number.isFinite(parsed) && parsed > max ? parsed : max;
      }, 0);
      if (maxOrderNum >= this.state.counters.orderSeq) {
        this.state.counters.orderSeq = maxOrderNum + 1;
      }

      broadcastEvent('SESSION_UPDATED', { source: 'supabase_hydration' });
      broadcastEvent('TABLE_STATUS_CHANGED', {});
      broadcastEvent('MENU_UPDATED', {});
      this.syncRealtimeScope();
    } catch (e) {
      console.warn('[Supabase] Refresh failed, preserving local cache', e);
    } finally {
      this.isRefreshing = false;
    }
  }

  public destroy(): void {
    this.realtimeChannels.forEach((ch) => supabase?.removeChannel(ch));
    this.realtimeChannels = [];
  }

  public resetToSeed(options?: { testMode?: boolean }): DbState {
    if (options?.testMode !== undefined) {
      this.testMode = options.testMode;
    }
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      try {
        window.localStorage.removeItem(DEMO_STORAGE_KEY);
      } catch {}
    }
    this.state = cloneSeedState();
    this.currentRestaurantId = null;
    this.currentQrToken = null;
    broadcastEvent('MENU_UPDATED', {});
    broadcastEvent('TABLE_STATUS_CHANGED', {});
    if (this.isRemoteActive()) {
      void this.tryHydrateFromSupabase();
    }
    return this.state;
  }

  public getState(): DbState {
    return this.state;
  }

  private persistLocal() {
    this.saveDemoLocalState();
  }

  public logAudit(
    restaurantId: string,
    action: string,
    entityType: string,
    entityId?: string,
    details?: Record<string, unknown>,
    userId?: string,
    userName?: string,
    persistRemote = false
  ) {
    const entry: AuditLog = {
      id: generateUUID(),
      restaurant_id: restaurantId,
      user_id: userId || null,
      user_name: userName || (userId ? 'Staff' : 'Client QR'),
      action,
      entity_type: entityType,
      entity_id: entityId,
      details,
      created_at: new Date().toISOString()
    };
    this.state.auditLogs.unshift(entry);
    if (persistRemote && restaurantId) {
      this.runRemote('audit_logs.insert', () => supabase!.from('audit_logs').insert(entry));
    }
  }

  /** Public entry point for repositories to append an audit log entry. */
  public appendAuditLog(
    restaurantId: string,
    action: string,
    entityType: string,
    entityId?: string,
    details?: Record<string, unknown>,
    userId?: string,
    userName?: string,
  ) {
    this.logAudit(restaurantId, action, entityType, entityId, details, userId, userName, true);
  }

  // --------------------------------------------------------------------------
  // RESTAURANTS & PROFILES
  // --------------------------------------------------------------------------
  public getRestaurant(restaurantId: string): Restaurant | undefined {
    return this.getState().restaurants.find((r) => r.id === restaurantId);
  }

  public getAllRestaurants(): Restaurant[] {
    return this.getState().restaurants;
  }

  public getRestaurantId(): string | null {
    if (this.currentRestaurantId) return this.currentRestaurantId;
    const state = this.getState();
    if (state.restaurants[0]?.id) return state.restaurants[0].id;
    if (state.restaurantUsers[0]?.restaurant_id) return state.restaurantUsers[0].restaurant_id;
    return null;
  }

  public setRestaurant(restaurantId: string): void {
    this.currentRestaurantId = restaurantId;
    this.syncRealtimeScope();
    if (this.isRemoteActive()) {
      void this.tryHydrateFromSupabase();
    }
  }

  public updateRestaurant(
    restaurantId: string,
    updates: Partial<
      Pick<
        Restaurant,
        'name' | 'tagline' | 'wifi_ssid' | 'wifi_password' | 'address' | 'phone' | 'currency' | 'tax_rate'
      >
    >,
    userId?: string,
    userName?: string
  ): Restaurant {
    const state = this.getState();
    const restaurant = state.restaurants.find((r) => r.id === restaurantId);
    if (!restaurant) throw new Error('Restaurant introuvable');

    const { id: _id, slug: _slug, created_at: _createdAt, ...safeUpdates } = updates as Partial<Restaurant>;
    void _id;
    void _slug;
    void _createdAt;

    const updatedAt = new Date().toISOString();
    Object.assign(restaurant, safeUpdates, { updated_at: updatedAt });

    const remotePayload: Record<string, unknown> = {
      ...safeUpdates,
      updated_at: updatedAt,
    };
    if ('wifi_ssid' in safeUpdates) {
      remotePayload.wifi_ssid = safeUpdates.wifi_ssid || null;
    }
    if ('wifi_password' in safeUpdates) {
      remotePayload.wifi_password = safeUpdates.wifi_password || null;
    }

    if (this.isRemoteActive()) {
      this.runRemoteMenu('restaurants.update', restaurantId, () =>
        supabase!.from('restaurants').update(remotePayload).eq('id', restaurantId)
      );
    }

    this.logAudit(
      restaurantId,
      'UPDATE_RESTAURANT',
      'RESTAURANT',
      restaurantId,
      {
        wifi_ssid: restaurant.wifi_ssid || null,
        wifi_updated: 'wifi_ssid' in safeUpdates || 'wifi_password' in safeUpdates,
      },
      userId,
      userName,
      true
    );
    this.persistLocal();
    broadcastEvent('MENU_UPDATED', restaurant);
    return restaurant;
  }

  public getProfileByUsername(username: string): Profile | undefined {
    return this.getState().profiles.find(
      (p) => (p.username || '').toUpperCase() === username.trim().toUpperCase() && p.is_active
    );
  }

  public getProfileByEmail(email: string): Profile | undefined {
    return this.getState().profiles.find(
      (p) => (p.email || '').toLowerCase() === email.trim().toLowerCase() && p.is_active
    );
  }

  public getProfileById(id: string): Profile | undefined {
    return this.getState().profiles.find((p) => p.id === id);
  }

  public getStaffProfiles(restaurantId: string): Profile[] {
    const userIds = this.getState().restaurantUsers
      .filter((ru) => ru.restaurant_id === restaurantId)
      .map((ru) => ru.user_id);
    return this.getState().profiles.filter((p) => userIds.includes(p.id));
  }

  public createServerProfile(
    restaurantId: string,
    username: string,
    fullName: string,
    email: string,
    role: UserRole = 'SERVER'
  ): Profile {
    this.getState();
    if (this.isRemoteActive()) {
      throw new Error(
        'En mode Supabase, les comptes du personnel doivent être créés via la page Inscription ou le tableau Supabase Auth.'
      );
    }

    const existing = this.state.profiles.find(
      (p) =>
        (p.username || '').toUpperCase() === username.trim().toUpperCase() ||
        (p.email || '').toLowerCase() === email.trim().toLowerCase()
    );
    if (existing) {
      throw new Error(`Un compte avec cet identifiant ou cet email existe déjà (${username})`);
    }

    const newProfile: Profile = {
      id: generateUUID(),
      email: email.trim().toLowerCase(),
      full_name: fullName.trim(),
      username: username.trim().toUpperCase(),
      role,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    this.state.profiles.push(newProfile);
    this.state.restaurantUsers.push({
      id: generateUUID(),
      restaurant_id: restaurantId,
      user_id: newProfile.id,
      role,
      created_at: new Date().toISOString()
    });

    this.logAudit(
      restaurantId,
      role === 'MANAGER' ? 'CREATE_MANAGER' : 'CREATE_SERVER',
      'PROFILE',
      newProfile.id,
      { username, fullName, role }
    );
    this.persistLocal();
    return newProfile;
  }

  public toggleServerStatus(serverId: string, restaurantId: string): Profile {
    this.getState();
    const p = this.state.profiles.find((prof) => prof.id === serverId);
    if (!p) throw new Error('Serveur introuvable');
    const isMember = this.state.restaurantUsers.some(
      (ru) => ru.user_id === serverId && ru.restaurant_id === restaurantId
    );
    if (!isMember) throw new Error("Ce profil n'appartient pas à cet établissement");

    p.is_active = !p.is_active;
    p.updated_at = new Date().toISOString();
    this.runRemote('profiles.toggleActive', () =>
      supabase!.from('profiles').update({ is_active: p.is_active, updated_at: p.updated_at }).eq('id', serverId)
    );
    this.logAudit(restaurantId, 'TOGGLE_SERVER_STATUS', 'PROFILE', serverId, { active: p.is_active }, undefined, undefined, true);
    this.persistLocal();
    return p;
  }

  public updateProfile(profileId: string, updates: Partial<Profile>): Profile {
    this.getState();
    const p = this.state.profiles.find((prof) => prof.id === profileId);
    if (!p) throw new Error('Profil introuvable');
    const { ...safeUpdates } = updates as Partial<Profile>;
    Object.assign(p, safeUpdates, { updated_at: new Date().toISOString() });
    this.runRemote('profiles.update', () =>
      supabase!.from('profiles').update({ ...safeUpdates, updated_at: p.updated_at }).eq('id', profileId)
    );
    const restUser = this.state.restaurantUsers.find((ru) => ru.user_id === profileId);
    this.logAudit(restUser?.restaurant_id || '', 'UPDATE_PROFILE', 'PROFILE', profileId, safeUpdates, profileId, p.full_name, true);
    this.persistLocal();
    return p;
  }

  // --------------------------------------------------------------------------
  // TABLES & ASSIGNMENTS
  // --------------------------------------------------------------------------
  public getTables(restaurantId: string): TableItem[] {
    return this.getState().tables.filter((t) => t.restaurant_id === restaurantId && t.is_active);
  }

  public getTableById(tableId: string): TableItem | undefined {
    return this.getState().tables.find((t) => t.id === tableId);
  }

  public getTableByToken(qrToken: string): TableItem | undefined {
    return this.getState().tables.find((t) => t.qr_token === qrToken && t.is_active);
  }

  public getTableByNumber(restaurantId: string, tableNumber: string): TableItem | undefined {
    return this.getState().tables.find(
      (t) => t.restaurant_id === restaurantId && t.table_number.toLowerCase() === tableNumber.trim().toLowerCase()
    );
  }

  public createTable(restaurantId: string, tableNumber: string, zone: string): TableItem {
    this.getState();
    const existing = this.state.tables.find(
      (t) => t.restaurant_id === restaurantId && t.table_number === tableNumber.trim()
    );
    if (existing) {
      if (!existing.is_active) {
        existing.is_active = true;
        existing.zone = zone;
        existing.updated_at = new Date().toISOString();
        this.runRemote('tables.reactivate', () =>
          supabase!
            .from('tables')
            .update({ is_active: true, zone: existing.zone, updated_at: existing.updated_at })
            .eq('id', existing.id)
        );
        this.persistLocal();
        broadcastEvent('TABLE_STATUS_CHANGED', existing);
        return existing;
      }
      throw new Error(`La table numéro ${tableNumber} existe déjà.`);
    }

    const newTable: TableItem = {
      id: generateUUID(),
      restaurant_id: restaurantId,
      table_number: tableNumber.trim(),
      zone: zone.trim() || 'Salle Principale',
      status: 'AVAILABLE',
      is_active: true,
      qr_token: generateUUID(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    this.state.tables.push(newTable);
    this.runRemote('tables.insert', () => supabase!.from('tables').insert(newTable));
    this.logAudit(restaurantId, 'CREATE_TABLE', 'TABLE', newTable.id, { tableNumber, zone }, undefined, undefined, true);
    this.persistLocal();
    broadcastEvent('TABLE_STATUS_CHANGED', newTable);
    return newTable;
  }

  public updateTable(tableId: string, updates: Partial<TableItem>): TableItem {
    this.getState();
    const t = this.state.tables.find((tbl) => tbl.id === tableId);
    if (!t) throw new Error('Table introuvable');
    const safe: Partial<TableItem> = { ...updates };
    delete safe.id;
    delete safe.restaurant_id;
    Object.assign(t, safe, { updated_at: new Date().toISOString() });
    this.runRemote('tables.update', () =>
      supabase!.from('tables').update({ ...safe, updated_at: t.updated_at }).eq('id', tableId)
    );
    this.logAudit(t.restaurant_id, 'UPDATE_TABLE', 'TABLE', tableId, safe, undefined, undefined, true);
    this.persistLocal();
    broadcastEvent('TABLE_STATUS_CHANGED', t);
    return t;
  }

  public deleteTable(tableId: string): void {
    this.getState();
    const idx = this.state.tables.findIndex((t) => t.id === tableId);
    if (idx === -1) throw new Error('Table introuvable');
    const t = this.state.tables[idx];
    const hasActiveSession = this.state.tableSessions.some(
      (s) => s.table_id === tableId && ['OPEN', 'ADDITION_REQUESTED', 'PAYMENT_PENDING'].includes(s.status)
    );
    if (hasActiveSession) throw new Error('Impossible de supprimer une table avec une session active');
    const hasHistory =
      this.state.tableSessions.some((s) => s.table_id === tableId) ||
      this.state.orders.some((o) => o.table_id === tableId) ||
      this.state.payments.some((p) => p.table_id === tableId) ||
      this.state.serviceRequests.some((r) => r.table_id === tableId);
    if (hasHistory) {
      throw new Error('Impossible de supprimer une table ayant un historique (sessions, commandes ou paiements). Désactivez-la à la place.');
    }
    this.state.tables.splice(idx, 1);
    this.runRemote('tables.delete', () => supabase!.from('tables').delete().eq('id', tableId));
    this.logAudit(t.restaurant_id, 'DELETE_TABLE', 'TABLE', tableId, {}, undefined, undefined, true);
    this.persistLocal();
    broadcastEvent('TABLE_STATUS_CHANGED', t);
  }

  public getServerAssignedTableIds(serverId: string): string[] {
    return this.getState().serverAssignments
      .filter((a) => a.server_id === serverId)
      .map((a) => a.table_id);
  }

  public setServerTableAssignments(restaurantId: string, serverId: string, tableIds: string[]) {
    this.getState();

    // The server must be an active member of this restaurant, and every
    // assigned table must belong to it — prevents cross-tenant assignments.
    const membership = this.state.restaurantUsers.find(
      (ru) => ru.restaurant_id === restaurantId && ru.user_id === serverId
    );
    if (!membership) {
      throw new Error("Ce serveur n'appartient pas à cet établissement");
    }
    const serverProfile = this.state.profiles.find((p) => p.id === serverId);
    if (!serverProfile || !serverProfile.is_active) {
      throw new Error('Ce serveur est désactivé');
    }
    const validTableIds = new Set(
      this.state.tables.filter((t) => t.restaurant_id === restaurantId).map((t) => t.id)
    );
    const invalid = tableIds.filter((id) => !validTableIds.has(id));
    if (invalid.length > 0) {
      throw new Error('Certaines tables n\'appartiennent pas à cet établissement');
    }

    this.state.serverAssignments = this.state.serverAssignments.filter(
      (a) => a.server_id !== serverId
    );
    const newAssignments: ServerTableAssignment[] = tableIds.map((tableId) => ({
      id: generateUUID(),
      restaurant_id: restaurantId,
      server_id: serverId,
      table_id: tableId,
      assigned_at: new Date().toISOString()
    }));
    this.state.serverAssignments.push(...newAssignments);

    if (this.isRemoteActive()) {
      this.runRemote('server_table_assignments.replace', async () => {
        const del = await supabase!
          .from('server_table_assignments')
          .delete()
          .eq('restaurant_id', restaurantId)
          .eq('server_id', serverId);
        if (del.error) return del;
        if (newAssignments.length === 0) return { data: [], error: null };
        return supabase!.from('server_table_assignments').insert(newAssignments);
      });
    }

    this.logAudit(restaurantId, 'ASSIGN_TABLES', 'SERVER_ASSIGNMENT', serverId, {
      tableCount: tableIds.length,
      tableIds
    }, undefined, undefined, true);
    this.persistLocal();
    broadcastEvent('TABLE_STATUS_CHANGED', {});
  }

  // --------------------------------------------------------------------------
  // TABLE SESSIONS
  // --------------------------------------------------------------------------
  public getActiveSession(tableId: string): TableSession | undefined {
    return this.getState().tableSessions.find(
      (s) => s.table_id === tableId && ['OPEN', 'ADDITION_REQUESTED', 'PAYMENT_PENDING'].includes(s.status)
    );
  }

  public getSessionById(sessionId: string): TableSession | undefined {
    return this.getState().tableSessions.find((s) => s.id === sessionId);
  }

  public getAllSessions(restaurantId: string): TableSession[] {
    return this.getState().tableSessions
      .filter((s) => s.restaurant_id === restaurantId)
      .sort((a, b) => new Date(b.opened_at).getTime() - new Date(a.opened_at).getTime());
  }

  public getOrCreateActiveSession(restaurantId: string, tableId: string): TableSession {
    this.getState();
    const table = this.state.tables.find((t) => t.id === tableId && t.restaurant_id === restaurantId);
    if (!table) {
      throw new Error("Table inexistante ou n'appartenant pas à cet établissement");
    }

    const existing = this.getActiveSession(tableId);
    if (existing) {
      return existing;
    }

    this.state.counters.sessionSeq += 1;
    const sessionCode = `SES-2026-${String(this.state.counters.sessionSeq).padStart(6, '0')}`;

    const newSession: TableSession = {
      id: generateUUID(),
      restaurant_id: restaurantId,
      table_id: tableId,
      session_code: sessionCode,
      status: 'OPEN',
      opened_at: new Date().toISOString(),
      closed_at: null,
      total_amount: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    this.state.tableSessions.push(newSession);
    table.status = 'OCCUPIED';
    table.updated_at = new Date().toISOString();

    if (this.isRemoteActive() && table.qr_token) {
      this.runRemote('rpc.open_qr_table_session', async () => {
        const res = await supabase!.rpc('open_qr_table_session', {
          p_qr_token: table.qr_token,
          p_session_id: newSession.id,
          p_session_code: newSession.session_code
        });
        if (!res.error && res.data) {
          const authoritative = res.data as TableSession;
          // Reconcile if another guest already opened an active session on the server
          this.state.tableSessions = this.state.tableSessions.filter(
            (s) => s.id !== newSession.id && s.id !== authoritative.id
          );
          this.state.tableSessions.push(authoritative);
          broadcastEvent('SESSION_UPDATED', authoritative);
        }
        return res;
      });
    } else {
      this.logAudit(restaurantId, 'OPEN_SESSION', 'TABLE_SESSION', newSession.id, {
        sessionCode,
        tableNumber: table.table_number
      });
    }

    this.persistLocal();
    broadcastEvent('SESSION_UPDATED', newSession);
    broadcastEvent('TABLE_STATUS_CHANGED', table);
    return newSession;
  }

  // --------------------------------------------------------------------------
  // ORDERS & POS TRANSMISSION
  // --------------------------------------------------------------------------
  public getOrdersBySession(sessionId: string): Order[] {
    const orders = this.getState().orders.filter((o) => o.session_id === sessionId);
    const items = this.getState().orderItems;
    return orders.map((o) => ({
      ...o,
      items: items.filter((it) => it.order_id === o.id)
    }));
  }

  public getAllOrders(restaurantId: string): Order[] {
    const state = this.getState();
    const orders = state.orders.filter((o) => o.restaurant_id === restaurantId);
    const items = state.orderItems;
    const tablesMap = new Map(state.tables.map((t) => [t.id, t.table_number]));

    return orders
      .map((o) => ({
        ...o,
        items: items.filter((it) => it.order_id === o.id),
        table_number: tablesMap.get(o.table_id) || '?'
      }))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  public getOrderById(orderId: string): Order | undefined {
    const state = this.getState();
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return undefined;
    const items = state.orderItems.filter((it) => it.order_id === order.id);
    const table = state.tables.find((t) => t.id === order.table_id);
    return {
      ...order,
      items,
      table_number: table ? table.table_number : order.table_number
    };
  }

  public cancelOrder(orderId: string, actorId?: string, actorName?: string): Order {
    return this.updateOrderStatus(orderId, 'CANCELLED', actorId, actorName);
  }

  public createOrder(
    restaurantId: string,
    sessionId: string,
    tableId: string,
    itemsToOrder: { productId: string; quantity: number; notes?: string }[],
    customerNotes?: string
  ): Order {
    this.getState();
    const session = this.state.tableSessions.find((s) => s.id === sessionId);
    if (!session || !['OPEN', 'ADDITION_REQUESTED'].includes(session.status)) {
      throw new Error('Impossible de commander sur une session fermée ou inexistante.');
    }
    if (session.restaurant_id !== restaurantId) {
      throw new Error("Cette session n'appartient pas à cet établissement");
    }

    const table = this.state.tables.find((t) => t.id === tableId);
    if (!table) throw new Error('Table invalide');
    if (table.restaurant_id !== restaurantId) {
      throw new Error("Cette table n'appartient pas à cet établissement");
    }

    if (itemsToOrder.length === 0) {
      throw new Error('Le panier est vide.');
    }

    let subtotal = 0;
    const orderItemsToCreate: OrderItem[] = [];
    const orderId = generateUUID();

    for (const item of itemsToOrder) {
      const prod = this.state.products.find((p) => p.id === item.productId && p.restaurant_id === restaurantId);
      if (!prod) {
        throw new Error(`Produit introuvable (ID: ${item.productId})`);
      }
      if (!prod.available) {
        throw new Error(`Le produit "${prod.name}" est actuellement indisponible.`);
      }
      if (item.quantity <= 0) {
        throw new Error('Quantité invalide.');
      }

      const itemTotal = Number((prod.price * item.quantity).toFixed(3));
      subtotal += itemTotal;

      orderItemsToCreate.push({
        id: generateUUID(),
        order_id: orderId,
        product_id: prod.id,
        product_name: prod.name,
        unit_price: prod.price,
        quantity: item.quantity,
        total_price: itemTotal,
        notes: item.notes
      });
    }

    this.state.counters.orderSeq += 1;
    const orderNumber = String(this.state.counters.orderSeq).padStart(3, '0');

    const newOrder: Order = {
      id: orderId,
      restaurant_id: restaurantId,
      session_id: sessionId,
      table_id: tableId,
      order_number: orderNumber,
      status: 'NEW',
      subtotal: Number(subtotal.toFixed(3)),
      total: Number(subtotal.toFixed(3)),
      notes: customerNotes,
      pos_status: 'PENDING',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      table_number: table.table_number
    };

    this.state.orders.push(newOrder);
    this.state.orderItems.push(...orderItemsToCreate);
    this.recalculateSessionTotal(sessionId);

    const notif: AppNotification = {
      id: generateUUID(),
      restaurant_id: restaurantId,
      table_id: tableId,
      title: 'Nouvelle commande',
      message: `Nouvelle commande #${orderNumber} — Table ${table.table_number} (${orderItemsToCreate.length} articles, ${newOrder.total.toFixed(3)} TND)`,
      type: 'ORDER_NEW',
      is_read: false,
      created_at: new Date().toISOString()
    };
    this.state.notifications.unshift(notif);

    if (this.isRemoteActive() && table.qr_token) {
      this.runRemote('edge.qr-mutate:order', async () => {
        const itemsPayload = itemsToOrder.map((it) => ({
          product_id: it.productId,
          quantity: it.quantity,
          notes: it.notes || null
        }));
        // Preferred: rate-limited Edge Function gateway. Fallback: direct RPC.
        const edge = await mutateQr('order', {
          qr_token: table.qr_token,
          items: itemsPayload,
          notes: customerNotes || null,
          order_id: orderId
        });
        let res: { data?: any; error: any };
        if (!edge.unavailable) {
          res = edge.ok
            ? { data: (edge.data as any)?.data ?? edge.data, error: null }
            : { data: null, error: { message: edge.error || 'Order rejected' } };
        } else {
          res = await supabase!.rpc('place_qr_order', {
            p_qr_token: table.qr_token,
            p_items: itemsPayload,
            p_notes: customerNotes || null,
            p_order_id: orderId,
            p_order_number: orderNumber
          });
        }
        if (!res.error && table.qr_token) {
          void this.hydrateQrTable(table.qr_token);
        }
        return res;
      });
    } else {
      this.logAudit(restaurantId, 'CREATE_ORDER', 'ORDER', orderId, {
        orderNumber,
        tableNumber: table.table_number,
        total: newOrder.total,
        itemCount: orderItemsToCreate.length
      });
    }

    this.persistLocal();

    const fullOrder = { ...newOrder, items: orderItemsToCreate };
    broadcastEvent('ORDER_CREATED', fullOrder);
    broadcastEvent('NOTIFICATION_CREATED', notif);
    broadcastEvent('SESSION_UPDATED', session);

    return fullOrder;
  }

  public transmitOrderToPos(orderId: string, serverId: string, serverName: string): Order {
    this.getState();
    const order = this.state.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Commande introuvable');

    if (!['NEW', 'ACCEPTED'].includes(order.status)) {
      throw new Error(`Transition invalide : la commande #${order.order_number} ne peut plus être transmise à la caisse (statut ${order.status}).`);
    }

    order.status = 'TRANSMITTED_TO_POS';
    order.pos_transmitted_at = new Date().toISOString();
    order.pos_transmitted_by = serverId;
    order.pos_status = 'TRANSMITTED';
    order.updated_at = new Date().toISOString();

    if (this.isRemoteActive()) {
      this.runRemote('rpc.staff_transmit_order_to_pos', () =>
        supabase!.rpc('staff_transmit_order_to_pos', { p_order_id: orderId })
      );
    } else {
      this.logAudit(
        order.restaurant_id,
        'TRANSMIT_TO_POS',
        'ORDER',
        orderId,
        {
          orderNumber: order.order_number,
          serverId,
          serverName,
          timestamp: order.pos_transmitted_at
        },
        serverId,
        serverName
      );
    }

    this.persistLocal();
    broadcastEvent('ORDER_UPDATED', order);
    return order;
  }

  public updateOrderStatus(orderId: string, status: OrderStatus, actorId?: string, actorName?: string): Order {
    this.getState();
    const order = this.state.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Commande introuvable');

    if (!canTransitionOrderStatus(order.status, status)) {
      throw new Error(`Transition de statut invalide : ${order.status} → ${status} (commande #${order.order_number}).`);
    }

    order.status = status;
    order.updated_at = new Date().toISOString();

    if (status === 'CANCELLED') {
      this.recalculateSessionTotal(order.session_id);
    }

    if (this.isRemoteActive()) {
      this.runRemote('rpc.staff_update_order_status', () =>
        supabase!.rpc('staff_update_order_status', {
          p_order_id: orderId,
          p_status: status
        })
      );
    } else {
      this.logAudit(
        order.restaurant_id,
        'UPDATE_ORDER_STATUS',
        'ORDER',
        orderId,
        {
          orderNumber: order.order_number,
          status
        },
        actorId,
        actorName
      );
    }

    this.persistLocal();
    broadcastEvent('ORDER_UPDATED', order);
    return order;
  }

  private recalculateSessionTotal(sessionId: string) {
    const session = this.state.tableSessions.find((s) => s.id === sessionId);
    if (!session) return;

    const sessionOrders = this.state.orders.filter(
      (o) => o.session_id === sessionId && o.status !== 'CANCELLED'
    );
    const sum = sessionOrders.reduce((acc, curr) => acc + curr.total, 0);
    session.total_amount = Number(sum.toFixed(3));
    session.updated_at = new Date().toISOString();
  }

  // --------------------------------------------------------------------------
  // SERVICE REQUESTS & BILL
  // --------------------------------------------------------------------------
  public getServiceRequests(restaurantId: string): ServiceRequest[] {
    return this.getState().serviceRequests
      .filter((r) => r.restaurant_id === restaurantId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  public getServiceRequestsByTable(tableId: string): ServiceRequest[] {
    return this.getState().serviceRequests
      .filter((r) => r.table_id === tableId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  public getServiceRequestById(requestId: string): ServiceRequest | undefined {
    return this.getState().serviceRequests.find((r) => r.id === requestId);
  }

  public requestBill(sessionId: string): TableSession {
    this.getState();
    const session = this.state.tableSessions.find((s) => s.id === sessionId);
    if (!session) throw new Error('Session introuvable');
    if (session.status === 'CLOSED' || session.status === 'PAID') {
      throw new Error('Cette session est déjà clôturée');
    }

    session.status = 'ADDITION_REQUESTED';
    session.updated_at = new Date().toISOString();

    const table = this.state.tables.find((t) => t.id === session.table_id);
    if (table) {
      table.status = 'BILL_REQUESTED';
      table.updated_at = new Date().toISOString();
    }

    const notif: AppNotification = {
      id: generateUUID(),
      restaurant_id: session.restaurant_id,
      table_id: session.table_id,
      title: 'Addition demandée',
      message: `Table ${table ? table.table_number : '?'} — Addition demandée (${session.total_amount.toFixed(3)} TND)`,
      type: 'BILL_REQUESTED',
      is_read: false,
      created_at: new Date().toISOString()
    };
    this.state.notifications.unshift(notif);

    if (this.isRemoteActive() && table?.qr_token) {
      this.runRemote('edge.qr-mutate:bill', async () => {
        const edge = await mutateQr('bill', { qr_token: table.qr_token });
        if (!edge.unavailable) {
          return edge.ok
            ? { data: (edge.data as any)?.data ?? edge.data, error: null }
            : { data: null, error: { message: edge.error || 'Bill request rejected' } };
        }
        return supabase!.rpc('request_qr_bill', { p_qr_token: table.qr_token });
      });
    } else {
      this.logAudit(session.restaurant_id, 'REQUEST_BILL', 'TABLE_SESSION', sessionId, {
        total: session.total_amount,
        tableNumber: table?.table_number
      });
    }

    this.persistLocal();
    broadcastEvent('SESSION_UPDATED', session);
    broadcastEvent('TABLE_STATUS_CHANGED', table);
    broadcastEvent('NOTIFICATION_CREATED', notif);
    return session;
  }

  public createServiceRequest(
    tableId: string,
    restaurantId: string,
    type: ServiceRequestType,
    sessionId?: string
  ): ServiceRequest {
    this.getState();
    const table = this.state.tables.find((t) => t.id === tableId);
    if (!table) throw new Error('Table introuvable');
    if (table.restaurant_id !== restaurantId) {
      throw new Error("Cette table n'appartient pas à cet établissement");
    }

    const req: ServiceRequest = {
      id: generateUUID(),
      restaurant_id: restaurantId,
      table_id: tableId,
      session_id: sessionId || null,
      type,
      status: 'PENDING',
      created_at: new Date().toISOString(),
      table_number: table.table_number
    };

    this.state.serviceRequests.unshift(req);

    const titleMap: Record<ServiceRequestType, string> = {
      CALL_SERVER: 'Client demande un serveur',
      BILL_REQUEST: "Demande d'addition",
      WATER_REQUEST: "Demande d'eau / verre",
      ICE_REQUEST: 'Demande de glaçons supplémentaires',
      ASHTRAY_REQUEST: 'Demande de cendrier',
      OTHER: 'Appel table'
    };

    const notif: AppNotification = {
      id: generateUUID(),
      restaurant_id: restaurantId,
      table_id: tableId,
      title: titleMap[type] || 'Appel Table',
      message: `${titleMap[type]} — Table ${table.table_number || '?'}`,
      type: 'CALL_SERVER',
      is_read: false,
      created_at: new Date().toISOString()
    };
    this.state.notifications.unshift(notif);

    if (this.isRemoteActive() && table.qr_token) {
      this.runRemote('edge.qr-mutate:service', async () => {
        const edge = await mutateQr('service', { qr_token: table.qr_token, type });
        if (!edge.unavailable) {
          return edge.ok
            ? { data: (edge.data as any)?.data ?? edge.data, error: null }
            : { data: null, error: { message: edge.error || 'Service request rejected' } };
        }
        return supabase!.rpc('create_qr_service_request', {
          p_qr_token: table.qr_token,
          p_type: type
        });
      });
    } else {
      this.logAudit(restaurantId, 'SERVICE_REQUEST', 'SERVICE_REQUEST', req.id, {
        type,
        tableNumber: table.table_number
      });
    }

    this.persistLocal();

    broadcastEvent('SERVICE_REQUESTED', req);
    broadcastEvent('NOTIFICATION_CREATED', notif);
    return req;
  }

  public resolveServiceRequest(requestId: string, resolvedBy: string, resolvedByName?: string): ServiceRequest {
    this.getState();
    const req = this.state.serviceRequests.find((r) => r.id === requestId);
    if (!req) throw new Error('Demande introuvable');

    req.status = 'RESOLVED';
    req.resolved_by = resolvedBy;
    req.resolved_at = new Date().toISOString();

    if (this.isRemoteActive()) {
      this.runRemote('rpc.staff_resolve_service_request', () =>
        supabase!.rpc('staff_resolve_service_request', { p_request_id: requestId })
      );
    } else {
      this.logAudit(req.restaurant_id, 'RESOLVE_SERVICE_REQUEST', 'SERVICE_REQUEST', requestId, {}, resolvedBy, resolvedByName);
    }

    this.persistLocal();
    broadcastEvent('SERVICE_REQUESTED', req);
    return req;
  }

  // --------------------------------------------------------------------------
  // PAYMENTS & SESSION CLOSING
  // --------------------------------------------------------------------------
  public confirmPayment(
    sessionId: string,
    method: PaymentMethod,
    confirmedBy: string,
    confirmedByName: string,
    notes?: string
  ): Payment {
    this.getState();
    const session = this.state.tableSessions.find((s) => s.id === sessionId);
    if (!session) throw new Error('Session introuvable');

    if (session.status === 'PAID' || session.status === 'CLOSED' || session.status === 'CANCELLED') {
      throw new Error('Cette session est déjà payée et fermée. Double paiement rejeté.');
    }

    // A session may only be settled after the customer requested the bill
    // (mirrors the staff_confirm_payment RPC guard).
    if (!['ADDITION_REQUESTED', 'PAYMENT_PENDING'].includes(session.status)) {
      throw new Error("La session doit faire l'objet d'une demande d'addition avant encaissement.");
    }

    const table = this.state.tables.find((t) => t.id === session.table_id);
    if (!table) throw new Error('Table introuvable');

    const paymentAmount = session.total_amount;

    const payment: Payment = {
      id: generateUUID(),
      restaurant_id: session.restaurant_id,
      session_id: sessionId,
      table_id: session.table_id,
      amount: paymentAmount,
      method,
      status: 'CONFIRMED',
      confirmed_by: confirmedBy,
      confirmed_at: new Date().toISOString(),
      notes,
      created_at: new Date().toISOString()
    };

    this.state.payments.unshift(payment);
    session.status = 'CLOSED';
    session.closed_at = new Date().toISOString();
    session.updated_at = new Date().toISOString();

    table.status = 'AVAILABLE';
    table.updated_at = new Date().toISOString();

    const notif: AppNotification = {
      id: generateUUID(),
      restaurant_id: session.restaurant_id,
      table_id: table.id,
      title: 'Paiement confirmé & Table libérée',
      message: `Table ${table.table_number} — Règlement ${paymentAmount.toFixed(3)} TND (${method}) validé par ${confirmedByName}. Table disponible.`,
      type: 'PAYMENT_RECEIVED',
      is_read: false,
      created_at: new Date().toISOString()
    };
    this.state.notifications.unshift(notif);

    if (this.isRemoteActive()) {
      this.runRemote('rpc.staff_confirm_payment', () =>
        supabase!.rpc('staff_confirm_payment', {
          p_session_id: sessionId,
          p_method: method,
          p_notes: notes || null
        })
      );
    } else {
      this.logAudit(
        session.restaurant_id,
        'PAYMENT_CONFIRMED',
        'PAYMENT',
        payment.id,
        {
          sessionCode: session.session_code,
          tableNumber: table.table_number,
          amount: paymentAmount,
          method,
          confirmedBy: confirmedByName
        },
        confirmedBy,
        confirmedByName
      );
    }

    this.persistLocal();
    broadcastEvent('PAYMENT_PROCESSED', payment);
    broadcastEvent('SESSION_UPDATED', session);
    broadcastEvent('TABLE_STATUS_CHANGED', table);
    broadcastEvent('NOTIFICATION_CREATED', notif);
    return payment;
  }

  // --------------------------------------------------------------------------
  // MENU MANAGEMENT
  // --------------------------------------------------------------------------
  public getCategories(restaurantId: string): Category[] {
    return this.getState().categories
      .filter((c) => c.restaurant_id === restaurantId && c.is_active)
      .sort((a, b) => a.display_order - b.display_order);
  }

  public getCategoryById(categoryId: string): Category | undefined {
    return this.getState().categories.find((c) => c.id === categoryId);
  }

  public getProducts(restaurantId: string): Product[] {
    return this.getState().products
      .filter((p) => p.restaurant_id === restaurantId)
      .sort((a, b) => a.display_order - b.display_order);
  }

  public getAvailableProducts(restaurantId: string): Product[] {
    return this.getState().products
      .filter((p) => p.restaurant_id === restaurantId && p.available)
      .sort((a, b) => a.display_order - b.display_order);
  }

  public createCategory(restaurantId: string, name: string, icon?: string): Category {
    this.getState();
    const newCat: Category = {
      id: generateUUID(),
      restaurant_id: restaurantId,
      name: name.trim(),
      icon: icon || 'Utensils',
      display_order: this.state.categories.length + 1,
      is_active: true,
      created_at: new Date().toISOString()
    };
    this.state.categories.push(newCat);
    this.runRemoteMenu('categories.insert', restaurantId, () => supabase!.from('categories').insert(newCat));
    this.logAudit(restaurantId, 'CREATE_CATEGORY', 'CATEGORY', newCat.id, { name }, undefined, undefined, true);
    this.persistLocal();
    broadcastEvent('MENU_UPDATED', newCat);
    return newCat;
  }

  public updateCategory(categoryId: string, updates: Partial<Category>): Category {
    this.getState();
    const c = this.state.categories.find((cat) => cat.id === categoryId);
    if (!c) throw new Error('Catégorie introuvable');
    const safe: Partial<Category> = { ...updates };
    delete safe.id;
    delete safe.restaurant_id;
    Object.assign(c, safe);
    this.runRemoteMenu('categories.update', c.restaurant_id, () => supabase!.from('categories').update(safe).eq('id', categoryId));
    this.logAudit(c.restaurant_id, 'UPDATE_CATEGORY', 'CATEGORY', categoryId, safe, undefined, undefined, true);
    this.persistLocal();
    broadcastEvent('MENU_UPDATED', c);
    return c;
  }

  public deleteCategory(categoryId: string): void {
    this.getState();
    const idx = this.state.categories.findIndex((c) => c.id === categoryId);
    if (idx === -1) throw new Error('Catégorie introuvable');
    const hasProducts = this.state.products.some((p) => p.category_id === categoryId);
    if (hasProducts) throw new Error('Impossible de supprimer une catégorie contenant des produits');
    const c = this.state.categories[idx];
    this.state.categories.splice(idx, 1);
    this.runRemoteMenu('categories.delete', c.restaurant_id, () => supabase!.from('categories').delete().eq('id', categoryId));
    this.logAudit(c.restaurant_id, 'DELETE_CATEGORY', 'CATEGORY', categoryId, {}, undefined, undefined, true);
    this.persistLocal();
    broadcastEvent('MENU_UPDATED', c);
  }

  public createProduct(
    restaurantId: string,
    productData: Omit<Product, 'id' | 'created_at' | 'updated_at' | 'restaurant_id'>
  ): Product {
    this.getState();
    const newProduct: Product = {
      ...productData,
      restaurant_id: restaurantId,
      id: generateUUID(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    this.state.products.push(newProduct);
    this.runRemoteMenu('products.insert', restaurantId, () => supabase!.from('products').insert(newProduct));
    this.logAudit(restaurantId, 'CREATE_PRODUCT', 'PRODUCT', newProduct.id, {
      name: newProduct.name,
      price: newProduct.price
    }, undefined, undefined, true);
    this.persistLocal();
    broadcastEvent('MENU_UPDATED', newProduct);
    return newProduct;
  }

  public getProductById(productId: string): Product | undefined {
    return this.getState().products.find((p) => p.id === productId);
  }

  public updateProduct(productId: string, updates: Partial<Product>): Product {
    this.getState();
    const p = this.state.products.find((prod) => prod.id === productId);
    if (!p) throw new Error('Produit introuvable');
    const safe: Partial<Product> = { ...updates };
    delete safe.id;
    delete safe.restaurant_id;
    Object.assign(p, safe, { updated_at: new Date().toISOString() });
    this.runRemoteMenu('products.update', p.restaurant_id, () =>
      supabase!.from('products').update({ ...safe, updated_at: p.updated_at }).eq('id', productId)
    );
    this.logAudit(p.restaurant_id, 'UPDATE_PRODUCT', 'PRODUCT', productId, safe, undefined, undefined, true);
    this.persistLocal();
    broadcastEvent('MENU_UPDATED', p);
    return p;
  }

  public toggleProductAvailability(productId: string): Product {
    this.getState();
    const p = this.state.products.find((prod) => prod.id === productId);
    if (!p) throw new Error('Produit introuvable');
    p.available = !p.available;
    p.updated_at = new Date().toISOString();
    this.runRemoteMenu('products.toggleAvailability', p.restaurant_id, () =>
      supabase!.from('products').update({ available: p.available, updated_at: p.updated_at }).eq('id', productId)
    );
    this.logAudit(p.restaurant_id, 'TOGGLE_PRODUCT_AVAILABILITY', 'PRODUCT', productId, {
      available: p.available
    }, undefined, undefined, true);
    this.persistLocal();
    broadcastEvent('MENU_UPDATED', p);
    return p;
  }

  public deleteProduct(productId: string): void {
    this.getState();
    const idx = this.state.products.findIndex((p) => p.id === productId);
    if (idx === -1) throw new Error('Produit introuvable');
    const activeOrder = this.state.orderItems.some((it) => it.product_id === productId);
    if (activeOrder) throw new Error('Impossible de supprimer un produit référencé par des commandes');
    const p = this.state.products[idx];
    this.state.products.splice(idx, 1);
    this.runRemoteMenu('products.delete', p.restaurant_id, () => supabase!.from('products').delete().eq('id', productId));
    this.logAudit(p.restaurant_id, 'DELETE_PRODUCT', 'PRODUCT', productId, { name: p.name }, undefined, undefined, true);
    this.persistLocal();
    broadcastEvent('MENU_UPDATED', p);
  }

  // --------------------------------------------------------------------------
  // NOTIFICATIONS & AUDIT
  // --------------------------------------------------------------------------
  public getNotifications(restaurantId: string, targetUserId?: string): AppNotification[] {
    const state = this.getState();
    return state.notifications
      .filter((n) => n.restaurant_id === restaurantId && (!n.target_user_id || n.target_user_id === targetUserId))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  public getNotificationById(notifId: string): AppNotification | undefined {
    return this.getState().notifications.find((n) => n.id === notifId);
  }

  public markNotificationAsRead(notifId: string): AppNotification | undefined {
    this.getState();
    const n = this.state.notifications.find((notif) => notif.id === notifId);
    if (n) {
      n.is_read = true;
      this.runRemote('notifications.markRead', () =>
        supabase!.from('notifications').update({ is_read: true }).eq('id', notifId)
      );
      this.persistLocal();
      return n;
    }
    return undefined;
  }

  public markAllNotificationsAsRead(restaurantId: string) {
    this.getState();
    this.state.notifications.forEach((n) => {
      if (n.restaurant_id === restaurantId) n.is_read = true;
    });
    this.runRemote('notifications.markAllRead', () =>
      supabase!.from('notifications').update({ is_read: true }).eq('restaurant_id', restaurantId).eq('is_read', false)
    );
    this.persistLocal();
  }

  public getAuditLogs(restaurantId: string): AuditLog[] {
    return this.getState().auditLogs
      .filter((l) => l.restaurant_id === restaurantId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  public getPayments(restaurantId: string): Payment[] {
    return this.getState().payments
      .filter((p) => p.restaurant_id === restaurantId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  public getPaymentById(paymentId: string): Payment | undefined {
    return this.getState().payments.find((p) => p.id === paymentId);
  }

  public getPaymentBySession(sessionId: string): Payment | undefined {
    return this.getState().payments.find((p) => p.session_id === sessionId);
  }

  public getPaymentByTable(tableId: string): Payment | undefined {
    const sessions = this.getState().tableSessions.filter((s) => s.table_id === tableId);
    const sessionIds = sessions.map((s) => s.id);
    return this.getState().payments.find((p) => sessionIds.includes(p.session_id));
  }
}

export const dbEngine = new DatabaseEngine();
