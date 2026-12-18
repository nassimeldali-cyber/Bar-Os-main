/**
 * LocalRepository - Concrete repository implementation backed by dbEngine.
 *
 * Business logic and UI layers depend on the interfaces in
 * lib/repositories/interfaces.ts, never on dbEngine directly
 * (Dependency Inversion). Each BarloungeRepositories property is a small
 * delegating object typed to its segregated interface, so consumers depend
 * only on what they need (Interface Segregation). A future SupabaseGateway
 * can replace any property without touching consumers (Open/Closed).
 *
 * dbEngine methods that are synchronous are wrapped in Promise.resolve() to
 * match the async repository contracts, keeping implementations swap-safe.
 */
import { dbEngine } from '../dbEngine';
import type {
  Restaurant, Profile, RestaurantUser, TableItem, TableSession,
  Category, Product, Order, OrderItem, Payment, ServiceRequest,
  AppNotification, AuditLog, ServerTableAssignment,
  OrderStatus, PaymentMethod, ServiceRequestType,
} from '../../types/database';
import { BarloungeRepositories, OrderItemInput } from './interfaces';

const single = <T>(value: T | undefined | null): T[] => (value ? [value] : []);
const pendingOnly = (list: ServiceRequest[]) => list.filter((r) => r.status === 'PENDING');

class Repo {
  // ------------------------------------------------------------------
  // Restaurants
  // ------------------------------------------------------------------
  getRestaurantById(id: string): Restaurant | undefined {
    return dbEngine.getRestaurant(id);
  }
  getAllRestaurants(): Restaurant[] {
    return dbEngine.getAllRestaurants();
  }
  updateRestaurant(id: string, updates: Partial<Restaurant>): void {
    dbEngine.updateRestaurant(id, updates);
  }

  // ------------------------------------------------------------------
  // Users / profiles
  // ------------------------------------------------------------------
  getProfileById(id: string): Profile | undefined {
    return dbEngine.getProfileById(id);
  }
  getProfileByEmail(email: string): Profile | undefined {
    return dbEngine.getProfileByEmail(email);
  }
  getProfileByUsername(username: string): Profile | undefined {
    return dbEngine.getProfileByUsername(username);
  }
  getStaffProfiles(restaurantId: string): Profile[] {
    return dbEngine.getStaffProfiles(restaurantId);
  }

  // ------------------------------------------------------------------
  // Restaurant users (memberships)
  // ------------------------------------------------------------------
  getMembershipsForRestaurant(restaurantId: string): RestaurantUser[] {
    return dbEngine.getState().restaurantUsers.filter((ru) => ru.restaurant_id === restaurantId);
  }
  getMembershipsForUser(userId: string): RestaurantUser[] {
    return dbEngine.getState().restaurantUsers.filter((ru) => ru.user_id === userId);
  }

  // ------------------------------------------------------------------
  // Tables
  // ------------------------------------------------------------------
  getTableById(id: string): TableItem | undefined {
    return dbEngine.getTableById(id);
  }
  getTableByToken(qrToken: string): TableItem | undefined {
    return dbEngine.getTableByToken(qrToken);
  }
  getTables(restaurantId: string): TableItem[] {
    return dbEngine.getTables(restaurantId);
  }
  createTable(restaurantId: string, data: Partial<TableItem>): TableItem {
    if (!data.table_number) throw new Error('table_number is required');
    return dbEngine.createTable(restaurantId, data.table_number, data.zone ?? 'Salle Principale');
  }
  updateTable(id: string, updates: Partial<TableItem>): void {
    dbEngine.updateTable(id, updates);
  }
  deleteTable(id: string): void {
    dbEngine.deleteTable(id);
  }

  // ------------------------------------------------------------------
  // Table sessions
  // ------------------------------------------------------------------
  getActiveByTable(tableId: string): TableSession | undefined {
    return dbEngine.getActiveSession(tableId);
  }
  getSessions(restaurantId: string): TableSession[] {
    return dbEngine.getAllSessions(restaurantId);
  }
  openOrGet(tableId: string, restaurantId: string): TableSession {
    return dbEngine.getOrCreateActiveSession(restaurantId, tableId);
  }
  requestBill(sessionId: string): TableSession {
    return dbEngine.requestBill(sessionId);
  }

  // ------------------------------------------------------------------
  // Staff assignments
  // ------------------------------------------------------------------
  getAssignmentsByServer(serverId: string): ServerTableAssignment[] {
    return dbEngine.getState().serverAssignments.filter((a) => a.server_id === serverId);
  }
  setAssignmentsForServer(serverId: string, restaurantId: string, tableIds: string[]): void {
    dbEngine.setServerTableAssignments(restaurantId, serverId, tableIds);
  }

  // ------------------------------------------------------------------
  // Categories
  // ------------------------------------------------------------------
  getCategories(restaurantId: string): Category[] {
    return dbEngine.getCategories(restaurantId);
  }
  createCategory(restaurantId: string, name: string, icon?: string): Category {
    return dbEngine.createCategory(restaurantId, name, icon);
  }
  updateCategory(id: string, updates: Partial<Category>): void {
    dbEngine.updateCategory(id, updates);
  }
  deleteCategory(id: string): void {
    dbEngine.deleteCategory(id);
  }

  // ------------------------------------------------------------------
  // Products
  // ------------------------------------------------------------------
  getProducts(restaurantId: string): Product[] {
    return dbEngine.getProducts(restaurantId);
  }
  getAvailableProducts(restaurantId: string): Product[] {
    return dbEngine.getAvailableProducts(restaurantId);
  }
  createProduct(
    restaurantId: string,
    data: Omit<Product, 'id' | 'created_at' | 'updated_at' | 'restaurant_id'>,
  ): Product {
    return dbEngine.createProduct(restaurantId, data);
  }
  updateProduct(id: string, updates: Partial<Product>): void {
    dbEngine.updateProduct(id, updates);
  }
  setProductAvailability(id: string, available: boolean): void {
    const current = dbEngine.getProductById(id);
    if (current && current.available !== available) {
      dbEngine.toggleProductAvailability(id);
    }
  }
  deleteProduct(id: string): void {
    dbEngine.deleteProduct(id);
  }

  // ------------------------------------------------------------------
  // Orders
  // ------------------------------------------------------------------
  getOrdersBySession(sessionId: string): Order[] {
    return dbEngine.getOrdersBySession(sessionId);
  }
  getOrderById(orderId: string): Order | undefined {
    return dbEngine.getOrderById(orderId);
  }
  getOrdersByRestaurant(restaurantId: string): Order[] {
    return dbEngine.getAllOrders(restaurantId);
  }
  getOrderItems(orderId: string): OrderItem[] {
    return dbEngine.getState().orderItems.filter((it) => it.order_id === orderId);
  }
  createOrder(
    restaurantId: string,
    sessionId: string,
    tableId: string,
    items: OrderItemInput[],
    notes?: string,
  ): Order {
    return dbEngine.createOrder(restaurantId, sessionId, tableId, items, notes);
  }
  updateOrderStatus(orderId: string, status: OrderStatus): void {
    dbEngine.updateOrderStatus(orderId, status);
  }
  cancelOrder(orderId: string): void {
    dbEngine.cancelOrder(orderId);
  }
  transmitOrderToPos(orderId: string): void {
    const order = dbEngine.getOrderById(orderId);
    dbEngine.transmitOrderToPos(orderId, order?.restaurant_id ?? '', order?.id ?? '');
  }

  // ------------------------------------------------------------------
  // Payments
  // ------------------------------------------------------------------
  getPaymentBySession(sessionId: string): Payment | undefined {
    return dbEngine.getPaymentBySession(sessionId);
  }
  getPayments(restaurantId: string): Payment[] {
    return dbEngine.getPayments(restaurantId);
  }
  confirmPayment(sessionId: string, method: PaymentMethod, notes?: string): Payment {
    return dbEngine.confirmPayment(sessionId, method, 'system', 'System', notes);
  }

  // ------------------------------------------------------------------
  // Service requests
  // ------------------------------------------------------------------
  getServiceRequests(restaurantId: string): ServiceRequest[] {
    return dbEngine.getServiceRequests(restaurantId);
  }
  createServiceRequest(
    tableId: string,
    restaurantId: string,
    type: ServiceRequestType,
    sessionId?: string,
  ): ServiceRequest {
    return dbEngine.createServiceRequest(tableId, restaurantId, type, sessionId);
  }
  resolveServiceRequest(id: string): void {
    dbEngine.resolveServiceRequest(id, 'system', 'System');
  }

  // ------------------------------------------------------------------
  // Notifications
  // ------------------------------------------------------------------
  getNotifications(restaurantId: string, targetUserId?: string): AppNotification[] {
    return dbEngine.getNotifications(restaurantId, targetUserId);
  }
  markNotificationRead(id: string): void {
    dbEngine.markNotificationAsRead(id);
  }
  markAllNotificationsRead(restaurantId: string): void {
    dbEngine.markAllNotificationsAsRead(restaurantId);
  }

  // ------------------------------------------------------------------
  // Audit logs
  // ------------------------------------------------------------------
  getAuditLogs(restaurantId: string, limit?: number): AuditLog[] {
    const logs = dbEngine.getAuditLogs(restaurantId);
    return limit ? logs.slice(0, limit) : logs;
  }
  appendAuditLog(entry: Omit<AuditLog, 'id' | 'created_at'>): void {
    dbEngine.appendAuditLog(
      entry.restaurant_id,
      entry.action,
      entry.entity_type,
      entry.entity_id,
      entry.details,
      entry.user_id,
      entry.user_name,
    );
  }
}

const repo = new Repo();

// Each property exposes only its segregated interface, delegating to Repo.
// Async interface methods wrap the synchronous Repo method in Promise.resolve.
export const repositories: BarloungeRepositories = {
  restaurants: {
    getById: (id) => repo.getRestaurantById(id),
    getAll: () => repo.getAllRestaurants(),
    update: (id, updates) => Promise.resolve(repo.updateRestaurant(id, updates)),
  },
  users: {
    getProfileById: (id) => repo.getProfileById(id),
    getProfileByEmail: (email) => repo.getProfileByEmail(email),
    getProfileByUsername: (username) => repo.getProfileByUsername(username),
    getStaffProfiles: (restaurantId) => repo.getStaffProfiles(restaurantId),
  },
  restaurantUsers: {
    getMembershipsForRestaurant: (restaurantId) => repo.getMembershipsForRestaurant(restaurantId),
    getMembershipsForUser: (userId) => repo.getMembershipsForUser(userId),
  },
  tables: {
    getById: (id) => repo.getTableById(id),
    getByToken: (qrToken) => repo.getTableByToken(qrToken),
    getTables: (restaurantId) => repo.getTables(restaurantId),
    create: (restaurantId, data) => repo.createTable(restaurantId, data),
    update: (id, updates) => Promise.resolve(repo.updateTable(id, updates)),
    delete: (id) => Promise.resolve(repo.deleteTable(id)),
  },
  sessions: {
    getActiveByTable: (tableId) => repo.getActiveByTable(tableId),
    getSessions: (restaurantId) => repo.getSessions(restaurantId),
    openOrGet: (tableId, restaurantId) => repo.openOrGet(tableId, restaurantId),
    requestBill: (sessionId) => repo.requestBill(sessionId),
  },
  assignments: {
    getByServer: (serverId) => repo.getAssignmentsByServer(serverId),
    setForServer: (serverId, restaurantId, tableIds) =>
      Promise.resolve(repo.setAssignmentsForServer(serverId, restaurantId, tableIds)),
  },
  categories: {
    getCategories: (restaurantId) => repo.getCategories(restaurantId),
    create: (restaurantId, name, icon) => repo.createCategory(restaurantId, name, icon),
    update: (id, updates) => Promise.resolve(repo.updateCategory(id, updates)),
    delete: (id) => Promise.resolve(repo.deleteCategory(id)),
  },
  products: {
    getProducts: (restaurantId) => repo.getProducts(restaurantId),
    getAvailableProducts: (restaurantId) => repo.getAvailableProducts(restaurantId),
    create: (restaurantId, data) => repo.createProduct(restaurantId, data),
    update: (id, updates) => Promise.resolve(repo.updateProduct(id, updates)),
    setAvailability: (id, available) =>
      Promise.resolve(repo.setProductAvailability(id, available)),
    delete: (id) => Promise.resolve(repo.deleteProduct(id)),
  },
  orders: {
    getOrdersBySession: (sessionId) => repo.getOrdersBySession(sessionId),
    getById: (orderId) => repo.getOrderById(orderId),
    getOrdersByRestaurant: (restaurantId) => repo.getOrdersByRestaurant(restaurantId),
    getItems: (orderId) => repo.getOrderItems(orderId),
    create: (restaurantId, sessionId, tableId, items, notes) =>
      Promise.resolve(repo.createOrder(restaurantId, sessionId, tableId, items, notes)),
    updateStatus: (orderId, status) => Promise.resolve(repo.updateOrderStatus(orderId, status)),
    cancel: (orderId) => Promise.resolve(repo.cancelOrder(orderId)),
    transmitToPos: (orderId) => Promise.resolve(repo.transmitOrderToPos(orderId)),
  },
  payments: {
    getPaymentsBySession: (sessionId) => single(repo.getPaymentBySession(sessionId)),
    getPaymentsByRestaurant: (restaurantId) => repo.getPayments(restaurantId),
    confirm: (sessionId, method, notes) =>
      Promise.resolve(repo.confirmPayment(sessionId, method, notes)),
  },
  serviceRequests: {
    getPendingByRestaurant: (restaurantId) => pendingOnly(repo.getServiceRequests(restaurantId)),
    create: (tableId, restaurantId, type, sessionId) =>
      repo.createServiceRequest(tableId, restaurantId, type, sessionId),
    resolve: (id) => Promise.resolve(repo.resolveServiceRequest(id)),
  },
  notifications: {
    getNotifications: (restaurantId, targetUserId) =>
      repo.getNotifications(restaurantId, targetUserId),
    markRead: (id) => Promise.resolve(repo.markNotificationRead(id)),
    markAllRead: (restaurantId) => Promise.resolve(repo.markAllNotificationsRead(restaurantId)),
  },
  auditLogs: {
    getAuditLogs: (restaurantId, limit) => repo.getAuditLogs(restaurantId, limit),
    append: (entry) => Promise.resolve(repo.appendAuditLog(entry)),
  },
};
