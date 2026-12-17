/**
 * DataService - Backend-only data access layer
 *
 * All database operations go through the NestJS backend.
 * Supabase is used ONLY for authentication (to get JWT tokens).
 */

import { backend, isBackendConfigured } from './backendClient';
import { supabase } from '../supabaseClient';
import type {
  Profile,
  Restaurant,
  TableItem,
  Category,
  Product,
  Order,
  Payment,
  TableSession,
  ServiceRequest,
  AppNotification,
  AuditLog,
} from '../../types/database';

// Error when backend is not configured
class BackendNotConfiguredError extends Error {
  constructor() {
    super('Backend is not configured. Set VITE_API_BASE_URL in your .env file.');
    this.name = 'BackendNotConfiguredError';
  }
}

// Ensure backend is configured
function ensureBackendConfigured() {
  if (!isBackendConfigured) {
    throw new BackendNotConfiguredError();
  }
}

// Get current auth token
async function getAuthToken(): Promise<string | null> {
  const session = await supabase?.auth.getSession();
  return session?.data?.session?.access_token || null;
}

// ============================================================================
// AUTHENTICATION (Supabase Auth only - for JWT tokens)
// ============================================================================

export const authService = {
  signIn: async (email: string, password: string) => {
    const { data, error } = await supabase!.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  },

  signUp: async (email: string, password: string, fullName: string) => {
    const { data, error } = await supabase!.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
      },
    });
    if (error) throw error;
    return data;
  },

  signOut: async () => {
    const { error } = await supabase!.auth.signOut();
    if (error) throw error;
  },

  getCurrentUser: async () => {
    const { data: { user }, error } = await supabase!.auth.getUser();
    if (error) throw error;
    return user;
  },

  onAuthStateChange: (callback: (event: string, session: any) => void) => {
    return supabase!.auth.onAuthStateChange(callback);
  },
};

// ============================================================================
// PROFILES & RESTAURANTS (via Backend)
// ============================================================================

export const profileService = {
  getProfile: async (userId: string): Promise<Profile | null> => {
    ensureBackendConfigured();
    // Use auth/me endpoint which returns profile and memberships
    const data = await backend.auth.me();
    // The response is { user, profile, memberships }
    if (!data.profile) return null;

    const profile = data.profile as Profile;
    const memberships = data.memberships || [];

    // If there are memberships, use the first one's role
    if (memberships.length > 0) {
      const firstMembership = memberships[0];
      profile.role = firstMembership.role as Profile['role'];
    }

    return profile;
  },

  getRestaurant: async (restaurantId: string): Promise<Restaurant | null> => {
    ensureBackendConfigured();
    return await backend.restaurants.get(restaurantId) as Restaurant;
  },

  getUserRestaurants: async (userId: string): Promise<Restaurant[]> => {
    ensureBackendConfigured();
    // Use auth/me endpoint which returns memberships
    const data = await backend.auth.me();
    const memberships = data.memberships || [];

    // Fetch each restaurant
    const restaurants: Restaurant[] = [];
    for (const membership of memberships) {
      const restaurant = await backend.restaurants.get(membership.restaurant_id) as Restaurant;
      if (restaurant) {
        restaurants.push(restaurant);
      }
    }

    return restaurants;
  },

  updateRestaurant: async (restaurantId: string, updates: Partial<Restaurant>): Promise<Restaurant> => {
    ensureBackendConfigured();
    return await backend.restaurants.update(restaurantId, updates) as Restaurant;
  },
};

// ============================================================================
// TABLES (via Backend)
// ============================================================================

export const tableService = {
  listTables: async (restaurantId: string, includeInactive = false): Promise<TableItem[]> => {
    ensureBackendConfigured();
    return await backend.tables.list(restaurantId, includeInactive) as TableItem[];
  },

  createTable: async (restaurantId: string, data: Partial<TableItem>): Promise<TableItem> => {
    ensureBackendConfigured();
    return await backend.tables.create(restaurantId, data) as TableItem;
  },

  updateTable: async (restaurantId: string, tableId: string, data: Partial<TableItem>): Promise<TableItem> => {
    ensureBackendConfigured();
    return await backend.tables.update(restaurantId, tableId, data) as TableItem;
  },

  deleteTable: async (restaurantId: string, tableId: string): Promise<void> => {
    ensureBackendConfigured();
    await backend.tables.remove(restaurantId, tableId);
  },

  rotateQr: async (restaurantId: string, tableId: string): Promise<TableItem> => {
    ensureBackendConfigured();
    return await backend.tables.rotateQr(restaurantId, tableId) as TableItem;
  },
};

// ============================================================================
// CATEGORIES (via Backend)
// ============================================================================

export const categoryService = {
  listCategories: async (restaurantId: string): Promise<Category[]> => {
    ensureBackendConfigured();
    return await backend.categories.list(restaurantId) as Category[];
  },

  createCategory: async (restaurantId: string, data: Partial<Category>): Promise<Category> => {
    ensureBackendConfigured();
    return await backend.categories.create(restaurantId, data) as Category;
  },

  updateCategory: async (restaurantId: string, categoryId: string, data: Partial<Category>): Promise<Category> => {
    ensureBackendConfigured();
    return await backend.categories.update(restaurantId, categoryId, data) as Category;
  },

  deleteCategory: async (restaurantId: string, categoryId: string): Promise<void> => {
    ensureBackendConfigured();
    await backend.categories.remove(restaurantId, categoryId);
  },
};

// ============================================================================
// PRODUCTS (via Backend)
// ============================================================================

export const productService = {
  listProducts: async (restaurantId: string, availableOnly = false): Promise<Product[]> => {
    ensureBackendConfigured();
    return await backend.products.list(restaurantId, availableOnly) as Product[];
  },

  createProduct: async (restaurantId: string, data: Partial<Product>): Promise<Product> => {
    ensureBackendConfigured();
    return await backend.products.create(restaurantId, data) as Product;
  },

  updateProduct: async (restaurantId: string, productId: string, data: Partial<Product>): Promise<Product> => {
    ensureBackendConfigured();
    return await backend.products.update(restaurantId, productId, data) as Product;
  },

  setAvailability: async (restaurantId: string, productId: string, available: boolean): Promise<Product> => {
    ensureBackendConfigured();
    return await backend.products.setAvailability(restaurantId, productId, available) as Product;
  },

  deleteProduct: async (restaurantId: string, productId: string): Promise<void> => {
    ensureBackendConfigured();
    await backend.products.remove(restaurantId, productId);
  },
};

// ============================================================================
// SESSIONS (via Backend)
// ============================================================================

export const sessionService = {
  listSessions: async (restaurantId: string, status?: string): Promise<TableSession[]> => {
    ensureBackendConfigured();
    return await backend.sessions.list(restaurantId, status) as TableSession[];
  },

  getActiveSession: async (tableId: string): Promise<TableSession | null> => {
    ensureBackendConfigured();
    return await backend.sessions.activeForTable(tableId) as TableSession | null;
  },
};

// ============================================================================
// ORDERS (via Backend)
// ============================================================================

export const orderService = {
  listOrders: async (restaurantId: string, filters?: { session_id?: string; status?: string }): Promise<Order[]> => {
    ensureBackendConfigured();
    return await backend.orders.list(restaurantId, filters) as Order[];
  },

  getOrder: async (orderId: string): Promise<Order> => {
    ensureBackendConfigured();
    return await backend.orders.get(orderId) as Order;
  },

  updateOrderStatus: async (orderId: string, status: string): Promise<Order> => {
    ensureBackendConfigured();
    return await backend.orders.updateStatus(orderId, status) as Order;
  },

  transmitOrder: async (orderId: string): Promise<Order> => {
    ensureBackendConfigured();
    return await backend.orders.transmit(orderId) as Order;
  },
};

// ============================================================================
// PAYMENTS (via Backend)
// ============================================================================

export const paymentService = {
  listPayments: async (restaurantId: string, sessionId?: string): Promise<Payment[]> => {
    ensureBackendConfigured();
    return await backend.payments.list(restaurantId, sessionId) as Payment[];
  },

  confirmPayment: async (sessionId: string, method: string, notes?: string): Promise<Payment> => {
    ensureBackendConfigured();
    return await backend.payments.confirm(sessionId, method, notes) as Payment;
  },
};

// ============================================================================
// SERVICE REQUESTS (via Backend)
// ============================================================================

export const serviceRequestService = {
  listServiceRequests: async (restaurantId: string, status?: string): Promise<ServiceRequest[]> => {
    ensureBackendConfigured();
    return await backend.serviceRequests.list(restaurantId, status) as ServiceRequest[];
  },

  resolveServiceRequest: async (requestId: string): Promise<ServiceRequest> => {
    ensureBackendConfigured();
    return await backend.serviceRequests.resolve(requestId) as ServiceRequest;
  },
};

// ============================================================================
// NOTIFICATIONS (via Backend)
// ============================================================================

export const notificationService = {
  listNotifications: async (restaurantId: string, unreadOnly = false): Promise<AppNotification[]> => {
    ensureBackendConfigured();
    return await backend.notifications.list(restaurantId, unreadOnly) as AppNotification[];
  },

  markAsRead: async (notificationId: string): Promise<AppNotification> => {
    ensureBackendConfigured();
    return await backend.notifications.markRead(notificationId) as AppNotification;
  },

  markAllAsRead: async (restaurantId: string): Promise<void> => {
    ensureBackendConfigured();
    await backend.notifications.markAllRead(restaurantId);
  },
};

// ============================================================================
// DASHBOARD (via Backend)
// ============================================================================

export const dashboardService = {
  getSummary: async (restaurantId: string): Promise<any> => {
    ensureBackendConfigured();
    return await backend.dashboard.summary(restaurantId);
  },
};

// ============================================================================
// AUDIT LOGS (via Backend)
// ============================================================================

export const auditLogService = {
  listAuditLogs: async (restaurantId: string, limit = 200): Promise<AuditLog[]> => {
    ensureBackendConfigured();
    return await backend.auditLogs.list(restaurantId, limit) as AuditLog[];
  },
};

// ============================================================================
// STAFF (via Backend)
// ============================================================================

export const staffService = {
  createStaff: async (
    restaurantId: string,
    data: { username: string; fullName: string; email: string; password: string }
  ): Promise<Profile> => {
    ensureBackendConfigured();
    return await backend.staff.create(restaurantId, data) as Profile;
  },

  setStaffStatus: async (restaurantId: string, userId: string, isActive: boolean): Promise<Profile> => {
    ensureBackendConfigured();
    return await backend.staff.setStatus(restaurantId, userId, isActive) as Profile;
  },
};
