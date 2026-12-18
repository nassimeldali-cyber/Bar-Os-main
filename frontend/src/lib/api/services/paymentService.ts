/**
 * PaymentService - Payment management via backend API.
 */
import { backend, isBackendConfigured } from '../backendClient';
import type { Payment } from '../../../types/database';

function ensureBackendConfigured() {
  if (!isBackendConfigured) {
    throw new Error('Backend is not configured. Set VITE_API_BASE_URL in your .env file.');
  }
}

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
