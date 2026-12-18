/**
 * ServiceRequestService - Service request management via backend API.
 */
import { backend, isBackendConfigured } from '../backendClient';
import type { ServiceRequest } from '../../../types/database';

function ensureBackendConfigured() {
  if (!isBackendConfigured) {
    throw new Error('Backend is not configured. Set VITE_API_BASE_URL in your .env file.');
  }
}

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
