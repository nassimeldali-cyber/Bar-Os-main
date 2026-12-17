/**
 * AuthContext - Backend-only data access version
 *
 * - Uses Supabase Auth ONLY for authentication (to get JWT tokens)
 * - All profile/restaurant data comes from the backend API
 * - No direct Supabase database access
 */

import React, { createContext, useContext, useState, useEffect } from 'react';
import { Profile, Restaurant, UserRole } from '../types/database';
import { authService, profileService } from '../lib/api/dataService';
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';
import { isBackendConfigured } from '../lib/api/backendClient';

interface AuthContextType {
  currentUser: Profile | null;
  currentRestaurant: Restaurant | null;
  role: UserRole | null;
  isLoading: boolean;
  isDemoMode: boolean;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  switchUser: (profileId: string) => void;
  signUp: (email: string, password: string, fullName: string) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

async function resolveProfileAndRestaurant(userId: string): Promise<{
  profile: Profile | null;
  restaurant: Restaurant | null;
}> {
  try {
    // Get profile from backend
    const profile = await profileService.getProfile(userId);

    if (!profile) {
      return { profile: null, restaurant: null };
    }

    // Get user's restaurants from backend
    let restaurant: Restaurant | null = null;
    const restaurants = await profileService.getUserRestaurants(userId);
    if (restaurants && restaurants.length > 0) {
      // Use the first restaurant (could add selection logic later)
      restaurant = restaurants[0];
    }

    return { profile, restaurant };
  } catch (error) {
    console.error('[AuthContext] Error resolving profile and restaurant:', error);
    return { profile: null, restaurant: null };
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);
  const [currentRestaurant, setCurrentRestaurant] = useState<Restaurant | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Demo mode is when backend is not configured
  const isDemoMode = !isBackendConfigured;

  useEffect(() => {
    if (isBackendConfigured && supabase) {
      let active = true;

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange(async (event, session) => {
        if (!active) return;

        if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session) {
          const { profile, restaurant } = await resolveProfileAndRestaurant(session.user.id);
          if (!active) return;

          if (profile && profile.is_active) {
            setCurrentUser(profile);
            if (restaurant) setCurrentRestaurant(restaurant);
          } else if (profile && !profile.is_active) {
            // Profile exists but is inactive
            setCurrentUser(null);
            setCurrentRestaurant(null);
          }
        } else if (event === 'SIGNED_OUT') {
          setCurrentUser(null);
          setCurrentRestaurant(null);
        }

        setIsLoading(false);
      });

      // Check initial session
      supabase.auth.getSession().then(async ({ data: { session } }) => {
        if (session && active) {
          const { profile, restaurant } = await resolveProfileAndRestaurant(session.user.id);
          if (active) {
            if (profile && profile.is_active) {
              setCurrentUser(profile);
              if (restaurant) setCurrentRestaurant(restaurant);
            }
          }
        }
        setIsLoading(false);
      });

      return () => {
        active = false;
        subscription.unsubscribe();
      };
    } else {
      // Demo mode or backend not configured
      setIsLoading(false);
    }
  }, []);

  const login = async (email: string, password: string): Promise<boolean> => {
    try {
      if (!isBackendConfigured) {
        throw new Error('Backend is not configured. Set VITE_API_BASE_URL in your .env file.');
      }

      const data = await authService.signIn(email, password);
      if (data.user) {
        const { profile, restaurant } = await resolveProfileAndRestaurant(data.user.id);
        if (profile && profile.is_active) {
          setCurrentUser(profile);
          if (restaurant) setCurrentRestaurant(restaurant);
          return true;
        }
      }
      return false;
    } catch (error: any) {
      console.error('[AuthContext] Login error:', error);
      throw error;
    }
  };

  const signUp = async (email: string, password: string, fullName: string): Promise<boolean> => {
    try {
      if (!isBackendConfigured) {
        throw new Error('Backend is not configured. Set VITE_API_BASE_URL in your .env file.');
      }

      const data = await authService.signUp(email, password, fullName);
      return !!data.user;
    } catch (error: any) {
      console.error('[AuthContext] Sign up error:', error);
      throw error;
    }
  };

  const logout = async () => {
    try {
      await authService.signOut();
      setCurrentUser(null);
      setCurrentRestaurant(null);
    } catch (error: any) {
      console.error('[AuthContext] Logout error:', error);
      throw error;
    }
  };

  const switchUser = (profileId: string) => {
    // In demo mode, allow switching between local profiles
    // In production with backend, this should not be used
    if (isDemoMode) {
      console.warn('[AuthContext] switchUser is for demo mode only');
    }
  };

  const value: AuthContextType = {
    currentUser,
    currentRestaurant,
    role: currentUser?.role || null,
    isLoading,
    isDemoMode,
    login,
    logout,
    switchUser,
    signUp,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
