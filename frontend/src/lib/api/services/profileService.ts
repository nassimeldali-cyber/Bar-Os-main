/**
 * ProfileService - Profiles & restaurants via backend API.
 */
import { backend, isBackendConfigured } from '../backendClient';
import type { Profile, Restaurant } from '../../../types/database';

class BackendNotConfiguredError extends Error {
  constructor() {
    super('Backend is not configured. Set VITE_API_BASE_URL in your .env file.');
    this.name = 'BackendNotConfiguredError';
  }
}

function ensureBackendConfigured() {
  if (!isBackendConfigured) {
    throw new BackendNotConfiguredError();
  }
}

export const profileService = {
  getProfile: async (userId: string): Promise<Profile | null> => {
    ensureBackendConfigured();
    const data = await backend.auth.me();
    if (!data.profile) return null;
    const profile = data.profile as Profile;
    const memberships = data.memberships || [];
    if (memberships.length > 0) {
      profile.role = memberships[0].role as Profile['role'];
    }
    return profile;
  },

  getRestaurant: async (restaurantId: string): Promise<Restaurant | null> => {
    ensureBackendConfigured();
    return await backend.restaurants.get(restaurantId) as Restaurant;
  },

  getUserRestaurants: async (userId: string): Promise<Restaurant[]> => {
    ensureBackendConfigured();
    const data = await backend.auth.me();
    const memberships = data.memberships || [];
    const restaurants: Restaurant[] = [];
    for (const membership of memberships) {
      const restaurant = await backend.restaurants.get(membership.restaurant_id) as Restaurant;
      if (restaurant) {
        restaurants.push(restaurant);
      }
    }
    return restaurants;
  },

  updateRestaurant: async (restaurantId: string, updates: Partial<Restaurant>): Promise<Restaurant> => {
    ensureBackendConfigured();
    return await backend.restaurants.update(restaurantId, updates) as Restaurant;
  },
};
