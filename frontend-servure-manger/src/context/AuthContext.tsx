/**
 * AuthContext - BarLounge SaaS
 * Provides user state, role guards, and authentication methods.
 * - Live mode: strictly uses Supabase Auth (email/password) and server-backed profiles.
 * - Demo mode (!isSupabaseConfigured): allows local profile switching for testing.
 */

import React, { createContext, useContext, useState, useEffect } from 'react';
import { Profile, Restaurant, UserRole } from '../types/database';
import { dbEngine } from '../lib/dbEngine';
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';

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
  if (!supabase) return { profile: null, restaurant: null };

  const { data: profile, error: profErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();

  if (profErr || !profile) {
    return { profile: null, restaurant: null };
  }

  const { data: restUsers } = await supabase
    .from('restaurant_users')
    .select('restaurant_id, role')
    .eq('user_id', profile.id)
    .limit(1);

  const membership = restUsers?.[0];
  const restId = membership?.restaurant_id;
  if (!restId) {
    return { profile: profile as Profile, restaurant: null };
  }

  // The role that governs permissions is the restaurant-scoped
  // restaurant_users.role, not the global profiles.role.
  const effectiveProfile: Profile = {
    ...(profile as Profile),
    role: (membership.role as Profile['role']) || (profile as Profile).role
  };

  dbEngine.setRestaurant(restId);
  await dbEngine.refreshStateFromSupabase();

  let restaurant = dbEngine.getAllRestaurants().find((r) => r.id === restId) || null;
  if (!restaurant) {
    const { data: restRow } = await supabase
      .from('restaurants')
      .select('*')
      .eq('id', restId)
      .single();
    if (restRow) {
      restaurant = restRow as Restaurant;
    }
  }

  return { profile: effectiveProfile, restaurant };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);
  const [currentRestaurant, setCurrentRestaurant] = useState<Restaurant | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const isDemoMode = !isSupabaseConfigured;

  useEffect(() => {
    if (isSupabaseConfigured && supabase) {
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
            await supabase!.auth.signOut();
            setCurrentUser(null);
            setCurrentRestaurant(null);
          }
        } else if (event === 'SIGNED_OUT') {
          setCurrentUser(null);
          setCurrentRestaurant(null);
        }
      });

      supabase.auth
        .getSession()
        .then(async ({ data: { session } }) => {
          if (!active) return;
          if (session) {
            const { profile, restaurant } = await resolveProfileAndRestaurant(session.user.id);
            if (!active) return;
            if (profile && profile.is_active) {
              setCurrentUser(profile);
              if (restaurant) setCurrentRestaurant(restaurant);
            }
          }
        })
        .finally(() => {
          if (active) setIsLoading(false);
        });

      return () => {
        active = false;
        subscription.unsubscribe();
      };
    } else {
      const defaultRest = dbEngine.getAllRestaurants()[0];
      setCurrentRestaurant(defaultRest || null);
      setIsLoading(false);
    }
  }, []);

  const login = async (email: string, password: string): Promise<boolean> => {
    if (isDemoMode || !supabase) {
      const profile = dbEngine.getProfileByEmail(email) || dbEngine.getProfileByUsername(email);
      if (profile && profile.is_active) {
        setCurrentUser(profile);
        const rest = dbEngine.getAllRestaurants()[0];
        if (rest) {
          setCurrentRestaurant(rest);
          dbEngine.setRestaurant(rest.id);
        }
        return true;
      }
      return false;
    }

    setIsLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error || !data.user) {
        return false;
      }

      const { profile, restaurant } = await resolveProfileAndRestaurant(data.user.id);
      if (!profile || !profile.is_active) {
        await supabase.auth.signOut();
        return false;
      }

      setCurrentUser(profile);
      if (restaurant) {
        setCurrentRestaurant(restaurant);
      }
      return true;
    } catch (e) {
      console.error('Login error', e);
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const signUp = async (email: string, password: string, fullName: string): Promise<boolean> => {
    if (isDemoMode || !supabase) {
      try {
        const restaurant = dbEngine.getAllRestaurants()[0];
        if (!restaurant) return false;

        const existing = dbEngine.getProfileByEmail(email);
        if (existing) return false;

        const username = email.trim().toLowerCase().split('@')[0].toUpperCase();
        const profile = dbEngine.createServerProfile(restaurant.id, username, fullName, email, 'MANAGER');

        setCurrentUser(profile);
        setCurrentRestaurant(restaurant);
        dbEngine.setRestaurant(restaurant.id);
        return true;
      } catch (e) {
        console.error('Signup error', e);
        return false;
      }
    }

    setIsLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            role: 'MANAGER',
          },
        },
      });

      if (error || !data.user) {
        return false;
      }

      if (data.session) {
        const { profile, restaurant } = await resolveProfileAndRestaurant(data.user.id);
        if (profile && profile.is_active) {
          setCurrentUser(profile);
          if (restaurant) setCurrentRestaurant(restaurant);
        }
      }

      return true;
    } catch (e) {
      console.error('Signup error', e);
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async (): Promise<void> => {
    if (!isDemoMode && supabase) {
      await supabase.auth.signOut();
    }
    setCurrentUser(null);
    if (!isDemoMode) {
      setCurrentRestaurant(null);
    }
  };

  const switchUser = (profileId: string) => {
    if (!isDemoMode) {
      console.warn('[Auth] switchUser is disabled in live Supabase mode.');
      return;
    }
    const prof = dbEngine.getProfileById(profileId);
    if (prof && prof.is_active) {
      setCurrentUser(prof);

      const restUsers = dbEngine.getState().restaurantUsers.filter((ru) => ru.user_id === prof.id);
      const restId = restUsers[0]?.restaurant_id;
      if (restId) {
        dbEngine.setRestaurant(restId);
        const rest = dbEngine.getAllRestaurants().find((r) => r.id === restId);
        if (rest) {
          setCurrentRestaurant(rest);
        }
      }
    }
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        currentRestaurant,
        role: currentUser?.role || null,
        isLoading,
        isDemoMode,
        login,
        logout,
        switchUser,
        signUp,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
