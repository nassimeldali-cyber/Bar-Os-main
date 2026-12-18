/**
 * CategoryService - Category management via backend API.
 */
import { backend, isBackendConfigured } from '../backendClient';
import type { Category } from '../../../types/database';

function ensureBackendConfigured() {
  if (!isBackendConfigured) {
    throw new Error('Backend is not configured. Set VITE_API_BASE_URL in your .env file.');
  }
}

export const categoryService = {
  listCategories: async (restaurantId: string): Promise<Category[]> => {
    ensureBackendConfigured();
    return await backend.categories.list(restaurantId) as Category[];
  },

  createCategory: async (restaurantId: string, data: Partial<Category>): Promise<Category> => {
    ensureBackendConfigured();
    return await backend.categories.create(restaurantId, data) as Category;
  },

  updateCategory: async (restaurantId: string, categoryId: string, data: Partial<Category>): Promise<Category> => {
    ensureBackendConfigured();
    return await backend.categories.update(restaurantId, categoryId, data) as Category;
  },

  deleteCategory: async (restaurantId: string, categoryId: string): Promise<void> => {
    ensureBackendConfigured();
    await backend.categories.remove(restaurantId, categoryId);
  },
};
