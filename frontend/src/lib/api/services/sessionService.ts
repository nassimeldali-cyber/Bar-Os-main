/**
 * SessionService - Table session management via backend API.
 */
import { backend, isBackendConfigured } from '../backendClient';
import type { TableSession } from '../../../types/database';

function ensureBackendConfigured() {
  if (!isBackendConfigured) {
    throw new Error('Backend is not configured. Set VITE_API_BASE_URL in your .env file.');
  }
}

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
