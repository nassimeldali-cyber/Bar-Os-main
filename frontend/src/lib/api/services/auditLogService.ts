/**
 * AuditLogService - Audit log management via backend API.
 */
import { backend, isBackendConfigured } from '../backendClient';
import type { AuditLog } from '../../../types/database';

function ensureBackendConfigured() {
  if (!isBackendConfigured) {
    throw new Error('Backend is not configured. Set VITE_API_BASE_URL in your .env file.');
  }
}

export const auditLogService = {
  listAuditLogs: async (restaurantId: string, limit = 200): Promise<AuditLog[]> => {
    ensureBackendConfigured();
    return await backend.auditLogs.list(restaurantId, limit) as AuditLog[];
  },
};
