/**
 * Repository contracts — BarLounge SaaS.
 *
 * Business logic depends on these interfaces, never on Supabase, Redis or
 * localStorage directly (Dependency Inversion). Two implementations exist:
 *
 *   - LocalRepository  : in-memory/localStorage demo engine (dbEngine, demo mode)
 *   - SupabaseGateway  : PostgREST + SECURITY DEFINER RPCs (dbEngine remote mode,
 *                        consolidated in the runRemote/hydrate paths)
 *
 * Interfaces are segregated per entity so consumers depend only on what they
 * need. Methods mirror the capabilities the UI actually use; expanding them
 * is additive (Open/Closed). Method names are entity-scoped so one concrete
 * class can implement every contract without signature collisions.
 */
import {
  Restaurant, Profile, RestaurantUser, TableItem, TableSession,
  Category, Product, Order, OrderItem, Payment, ServiceRequest,
  AppNotification, AuditLog, ServerTableAssignment,
  OrderStatus, PaymentMethod, ServiceRequestType,
} from '../../types/database';

export interface RestaurantRepository {
  getById(id: string): Restaurant | undefined;
  getAll(): Restaurant[];
  update(id: string, updates: Partial<Restaurant>): Promise<void>;
}

export interface UserRepository {
  getProfileById(id: string): Profile | undefined;
  getProfileByEmail(email: string): Profile | undefined;
  getProfileByUsername(username: string): Profile | undefined;
  getStaffProfiles(restaurantId: string): Profile[];
}

export interface RestaurantUserRepository {
  getMembershipsForRestaurant(restaurantId: string): RestaurantUser[];
  getMembershipsForUser(userId: string): RestaurantUser[];
}

export interface TableRepository {
  getById(id: string): TableItem | undefined;
  getByToken(qrToken: string): TableItem | undefined;
  getTables(restaurantId: string): TableItem[];
  create(restaurantId: string, data: Partial<TableItem>): TableItem;
  update(id: string, updates: Partial<TableItem>): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface TableSessionRepository {
  getActiveByTable(tableId: string): TableSession | undefined;
  getSessions(restaurantId: string): TableSession[];
  /** Opens a session or returns the existing active one (idempotent). */
  openOrGet(tableId: string, restaurantId: string): TableSession;
  requestBill(sessionId: string): TableSession;
}

export interface StaffAssignmentRepository {
  getByServer(serverId: string): ServerTableAssignment[];
  setForServer(serverId: string, restaurantId: string, tableIds: string[]): Promise<void>;
}

export interface CategoryRepository {
  getCategories(restaurantId: string): Category[];
  create(restaurantId: string, name: string, icon?: string): Category;
  update(id: string, updates: Partial<Category>): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface ProductRepository {
  getProducts(restaurantId: string): Product[];
  getAvailableProducts(restaurantId: string): Product[];
  create(restaurantId: string, data: Omit<Product, 'id' | 'created_at' | 'updated_at' | 'restaurant_id'>): Product;
  update(id: string, updates: Partial<Product>): Promise<void>;
  setAvailability(id: string, available: boolean): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface OrderRepository {
  getOrdersBySession(sessionId: string): Order[];
  getById(orderId: string): Order | undefined;
  getOrdersByRestaurant(restaurantId: string): Order[];
  getItems(orderId: string): OrderItem[];
  /** Creates an order; remote impl delegates to place_qr_order RPC (idempotent). */
  create(restaurantId: string, sessionId: string, tableId: string, items: OrderItemInput[], notes?: string): Promise<Order>;
  updateStatus(orderId: string, status: OrderStatus): Promise<void>;
  cancel(orderId: string): Promise<void>;
  transmitToPos(orderId: string): Promise<void>;
}

export interface OrderItemInput {
  productId: string;
  quantity: number;
  notes?: string;
}

export interface PaymentRepository {
  getPaymentsBySession(sessionId: string): Payment[];
  getPaymentsByRestaurant(restaurantId: string): Payment[];
  /** Confirms payment + closes session atomically via staff_confirm_payment RPC. */
  confirm(sessionId: string, method: PaymentMethod, notes?: string): Promise<Payment>;
}

export interface ServiceRequestRepository {
  getPendingByRestaurant(restaurantId: string): ServiceRequest[];
  create(tableId: string, restaurantId: string, type: ServiceRequestType, sessionId?: string): ServiceRequest;
  resolve(id: string): Promise<void>;
}

export interface NotificationRepository {
  getNotifications(restaurantId: string, targetUserId?: string): AppNotification[];
  markRead(id: string): Promise<void>;
  markAllRead(restaurantId: string): Promise<void>;
}

export interface AuditLogRepository {
  getAuditLogs(restaurantId: string, limit?: number): AuditLog[];
  append(entry: Omit<AuditLog, 'id' | 'created_at'>): Promise<void>;
}

/** Aggregate used by the composition root (src/lib/repositories/localRepository.ts). */
export interface BarloungeRepositories {
  restaurants: RestaurantRepository;
  users: UserRepository;
  restaurantUsers: RestaurantUserRepository;
  tables: TableRepository;
  sessions: TableSessionRepository;
  assignments: StaffAssignmentRepository;
  categories: CategoryRepository;
  products: ProductRepository;
  orders: OrderRepository;
  payments: PaymentRepository;
  serviceRequests: ServiceRequestRepository;
  notifications: NotificationRepository;
  auditLogs: AuditLogRepository;
}
