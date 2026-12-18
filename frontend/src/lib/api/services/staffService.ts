/**
 * StaffService - Staff management via backend API.
 */
import { backend, isBackendConfigured } from '../backendClient';
import type { Profile } from '../../../types/database';

function ensureBackendConfigured() {
  if (!isBackendConfigured) {
    throw new Error('Backend is not configured. Set VITE_API_BASE_URL in your .env file.');
  }
}

export const staffService = {
  createStaff: async (
    restaurantId: string,
    data: { username: string; fullName: string; email: string; password: string }
  ): Promise<Profile> => {
    ensureBackendConfigured();
    return await backend.staff.create(restaurantId, data) as Profile;
  },

  setStaffStatus: async (restaurantId: string, userId: string, isActive: boolean): Promise<Profile> => {
    ensureBackendConfigured();
    return await backend.staff.setStatus(restaurantId, userId, isActive) as Profile;
  },
};
