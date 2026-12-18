/**
 * DataService - Backend-only data access layer
 *
 * Re-exports all domain services from individual files under services/.
 * Each service has a Single Responsibility for its domain.
 *
 * All database operations go through the NestJS backend.
 * Supabase is used ONLY for authentication (to get JWT tokens).
 */

export { authService } from './services/authService';
export { profileService } from './services/profileService';
export { tableService } from './services/tableService';
export { categoryService } from './services/categoryService';
export { productService } from './services/productService';
export { sessionService } from './services/sessionService';
export { orderService } from './services/orderService';
export { paymentService } from './services/paymentService';
export { serviceRequestService } from './services/serviceRequestService';
export { notificationService } from './services/notificationService';
export { dashboardService } from './services/dashboardService';
export { auditLogService } from './services/auditLogService';
export { staffService } from './services/staffService';
