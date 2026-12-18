/**
 * TableService - Table management via backend API.
 */
import { backend, isBackendConfigured } from '../backendClient';
import type { TableItem } from '../../../types/database';

function ensureBackendConfigured() {
  if (!isBackendConfigured) {
    throw new Error('Backend is not configured. Set VITE_API_BASE_URL in your .env file.');
  }
}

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
