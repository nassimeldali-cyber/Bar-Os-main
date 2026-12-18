/**
 * ProductService - Product management via backend API.
 */
import { backend, isBackendConfigured } from '../backendClient';
import type { Product } from '../../../types/database';

function ensureBackendConfigured() {
  if (!isBackendConfigured) {
    throw new Error('Backend is not configured. Set VITE_API_BASE_URL in your .env file.');
  }
}

export const productService = {
  listProducts: async (restaurantId: string, availableOnly = false): Promise<Product[]> => {
    ensureBackendConfigured();
    return await backend.products.list(restaurantId, availableOnly) as Product[];
  },

  createProduct: async (restaurantId: string, data: Partial<Product>): Promise<Product> => {
    ensureBackendConfigured();
    return await backend.products.create(restaurantId, data) as Product;
  },

  updateProduct: async (restaurantId: string, productId: string, data: Partial<Product>): Promise<Product> => {
    ensureBackendConfigured();
    return await backend.products.update(restaurantId, productId, data) as Product;
  },

  setAvailability: async (restaurantId: string, productId: string, available: boolean): Promise<Product> => {
    ensureBackendConfigured();
    return await backend.products.setAvailability(restaurantId, productId, available) as Product;
  },

  deleteProduct: async (restaurantId: string, productId: string): Promise<void> => {
    ensureBackendConfigured();
    await backend.products.remove(restaurantId, productId);
  },
};
