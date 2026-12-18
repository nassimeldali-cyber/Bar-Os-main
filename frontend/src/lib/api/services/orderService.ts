/**
 * OrderService - Order management via backend API.
 */
import { backend, isBackendConfigured } from '../backendClient';
import type { Order } from '../../../types/database';

function ensureBackendConfigured() {
  if (!isBackendConfigured) {
    throw new Error('Backend is not configured. Set VITE_API_BASE_URL in your .env file.');
  }
}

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
