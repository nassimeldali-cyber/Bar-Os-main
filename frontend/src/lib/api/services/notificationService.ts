/**
 * NotificationService - Notification management via backend API.
 */
import { backend, isBackendConfigured } from '../backendClient';
import type { AppNotification } from '../../../types/database';

function ensureBackendConfigured() {
  if (!isBackendConfigured) {
    throw new Error('Backend is not configured. Set VITE_API_BASE_URL in your .env file.');
  }
}

export const notificationService = {
  listNotifications: async (restaurantId: string, unreadOnly = false): Promise<AppNotification[]> => {
    ensureBackendConfigured();
    return await backend.notifications.list(restaurantId, unreadOnly) as AppNotification[];
  },

  markAsRead: async (notificationId: string): Promise<AppNotification> => {
    ensureBackendConfigured();
    return await backend.notifications.markRead(notificationId) as AppNotification;
  },

  markAllAsRead: async (restaurantId: string): Promise<void> => {
    ensureBackendConfigured();
    await backend.notifications.markAllRead(restaurantId);
  },
};
