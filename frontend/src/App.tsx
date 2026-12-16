/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, lazy, Suspense } from 'react';
import { AuthProvider, useAuth } from './context/AuthContextBackend';
import { RealtimeProvider, useRealtime } from './context/RealtimeContext';
import { Navbar } from './components/common/Navbar';
import { ClientView } from './components/client/ClientView';
import { LoginPage } from './components/auth/LoginPage';
import { SignupPage } from './components/auth/SignupPage';
import { dbEngine } from './lib/dbEngine';
import { isSupabaseConfigured } from './lib/supabaseClient';
import { Bell, ShieldAlert, X } from 'lucide-react';

// Route-level code splitting: heavy staff/manager views and auth flows load
// on demand so the initial client bundle stays small.
const ServerView = lazy(() => import('./components/server/ServerView').then((m) => ({ default: m.ServerView })));
const ManagerView = lazy(() => import('./components/manager/ManagerView').then((m) => ({ default: m.ManagerView })));

function MainApp() {
  const { currentUser, isLoading, isDemoMode } = useAuth();
  const { latestBanner, clearBanner } = useRealtime();

  const [currentView, setCurrentView] = useState<'CLIENT' | 'SERVER' | 'MANAGER'>('CLIENT');
  const [authMode, setAuthMode] = useState<'LOGIN' | 'SIGNUP'>('LOGIN');
  const [clientRestaurantId, setClientRestaurantId] = useState<string>(
    dbEngine.getAllRestaurants()[0]?.id || ''
  );
  const [clientTableId, setClientTableId] = useState<string>(() => {
    if (isSupabaseConfigured) return '';
    return dbEngine.getTables(dbEngine.getAllRestaurants()[0]?.id || '')[0]?.id || '';
  });
  const [clientQrToken, setClientQrToken] = useState<string | undefined>(() => {
    if (isSupabaseConfigured) return undefined;
    return dbEngine.getTables(dbEngine.getAllRestaurants()[0]?.id || '')[0]?.qr_token;
  });

  const handleSwitchAuthMode = (mode: 'LOGIN' | 'SIGNUP') => {
    setAuthMode(mode);
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const urlTable = urlParams.get('table');
      const urlRestaurant = urlParams.get('restaurant');
      const urlToken = urlParams.get('token');

      if (urlToken) {
        setClientQrToken(urlToken);
        if (urlTable) setClientTableId(urlTable);
        if (urlRestaurant) setClientRestaurantId(urlRestaurant);
        setCurrentView('CLIENT');
      } else if (urlTable && urlRestaurant && isDemoMode) {
        setClientTableId(urlTable);
        setClientRestaurantId(urlRestaurant);
        setClientQrToken(dbEngine.getTableById(urlTable)?.qr_token);
        setCurrentView('CLIENT');
      } else if (isDemoMode) {
        const tables = dbEngine.getTables(clientRestaurantId);
        if (tables.length > 0 && !clientTableId) {
          setClientTableId(tables[0].id);
          setClientQrToken(tables[0].qr_token);
        }
      }
    }
  }, [clientRestaurantId, isDemoMode]);

  useEffect(() => {
    if (currentUser) {
      if (currentUser.role === 'MANAGER' && currentView === 'CLIENT') {
        setCurrentView('MANAGER');
      } else if (currentUser.role === 'SERVER' && currentView === 'CLIENT') {
        setCurrentView('SERVER');
      }
    }
  }, [currentUser]);

  const handleNavigate = (
    view: 'CLIENT' | 'SERVER' | 'MANAGER',
    params?: { tableId?: string; restaurantId?: string; qrToken?: string }
  ) => {
    if (params?.tableId) setClientTableId(params.tableId);
    if (params?.restaurantId) setClientRestaurantId(params.restaurantId);
    if (params?.qrToken) setClientQrToken(params.qrToken);
    setCurrentView(view);
  };

  const handleOpenTableClient = (restaurantId: string, tableId: string, qrToken?: string) => {
    setClientRestaurantId(restaurantId);
    setClientTableId(tableId);
    setClientQrToken(qrToken || dbEngine.getTableById(tableId)?.qr_token);
    setCurrentView('CLIENT');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="text-slate-400">Chargement...</div>
      </div>
    );
  }

  const needsAuth = (currentView === 'SERVER' || currentView === 'MANAGER') && !currentUser;
  const managerDenied = currentView === 'MANAGER' && currentUser && currentUser.role !== 'MANAGER';

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans selection:bg-amber-400 selection:text-slate-950">
      {!needsAuth ? (
        <>
          <Navbar currentView={currentView} onNavigate={handleNavigate} onSwitchAuthMode={handleSwitchAuthMode} />

          {latestBanner && (
            <div className="fixed top-20 right-4 z-50 max-w-sm w-full bg-slate-900 text-white rounded-2xl p-4 shadow-2xl border border-slate-700 animate-in slide-in-from-top-3 flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 font-bold mt-0.5">
                <Bell className="w-4 h-4" />
              </div>
              <div className="flex-1">
                <h4 className="font-bold text-xs text-amber-300">{latestBanner.title}</h4>
                <p className="text-xs text-slate-200 mt-0.5 leading-snug">{latestBanner.message}</p>
              </div>
              <button
                onClick={clearBanner}
                aria-label="Fermer l'alerte"
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex-1">
            {currentView === 'CLIENT' && (
              <ClientView
                restaurantId={clientRestaurantId}
                tableId={clientTableId}
                qrToken={clientQrToken}
                onSwitchTable={
                  isDemoMode
                    ? (newId) => {
                        setClientTableId(newId);
                        setClientQrToken(dbEngine.getTableById(newId)?.qr_token);
                      }
                    : undefined
                }
              />
            )}

            {currentView === 'SERVER' && (
              <Suspense fallback={<div className="min-h-screen bg-slate-100 flex items-center justify-center text-slate-400">Chargement de l'espace Serveur...</div>}>
                <ServerView onOpenTableClient={handleOpenTableClient} />
              </Suspense>
            )}

            {currentView === 'MANAGER' && (
              managerDenied ? (
                <div className="max-w-md mx-auto mt-16 p-8 bg-white rounded-3xl border border-slate-200 shadow-sm text-center">
                  <ShieldAlert className="w-12 h-12 text-amber-500 mx-auto mb-3" />
                  <h2 className="text-lg font-black text-slate-900">Accès réservé aux gérants</h2>
                  <p className="text-xs text-slate-500 mt-1 mb-5">
                    Votre compte ({currentUser?.role}) ne dispose pas des autorisations pour accéder au back-office Gérant.
                  </p>
                  <button
                    onClick={() => setCurrentView('SERVER')}
                    className="py-2.5 px-5 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition"
                  >
                    Retour à l'espace Serveur
                  </button>
                </div>
              ) : (
                <Suspense fallback={<div className="min-h-screen bg-slate-100 flex items-center justify-center text-slate-400">Chargement du back-office Gérant...</div>}>
                  <ManagerView onOpenTableClient={handleOpenTableClient} />
                </Suspense>
              )
            )}
          </div>
        </>
      ) : authMode === 'LOGIN' ? (
        <LoginPage onSwitchToSignup={() => setAuthMode('SIGNUP')} />
      ) : (
        <SignupPage onSwitchToLogin={() => setAuthMode('LOGIN')} />
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <RealtimeProvider>
        <MainApp />
      </RealtimeProvider>
    </AuthProvider>
  );
}
