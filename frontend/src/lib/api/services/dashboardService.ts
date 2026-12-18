/**
 * DashboardService - Dashboard summary via backend API.
 */
import { backend, isBackendConfigured } from '../backendClient';

function ensureBackendConfigured() {
  if (!isBackendConfigured) {
    throw new Error('Backend is not configured. Set VITE_API_BASE_URL in your .env file.');
  }
}

export const dashboardService = {
  getSummary: async (restaurantId: string): Promise<any> => {
    ensureBackendConfigured();
    return await backend.dashboard.summary(restaurantId);
  },
};
