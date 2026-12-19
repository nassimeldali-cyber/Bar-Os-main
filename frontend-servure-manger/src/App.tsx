/**
 * BarLounge Staff App (frontend-servure-manger)
 *
 * Web app for the SERVER (espace serveur) and MANAGER (back-office) views.
 * The CLIENT (QR table) experience lives in `frontend-client`.
 *
 * Auth: Supabase Auth (JWT) via `AuthContext`; business/data access goes through
 * the NestJS backend when `VITE_API_BASE_URL` is set, else Supabase via dbEngine.
 */

import React, { useState, useEffect, lazy, Suspense } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { RealtimeProvider, useRealtime } from './context/RealtimeContext';
import { StaffNavbar } from './components/common/StaffNavbar';
import { LoginPage } from './components/auth/LoginPage';
import { SignupPage } from './components/auth/SignupPage';
import { Bell, ShieldAlert, X } from 'lucide-react';

// Route-level code splitting: the heavy staff views load on demand.
const ServerView = lazy(() => import('./components/server/ServerView').then((m) => ({ default: m.ServerView })));
const ManagerView = lazy(() => import('./components/manager/ManagerView').then((m) => ({ default: m.ManagerView })));

type StaffView = 'SERVER' | 'MANAGER';

function StaffApp() {
  const { currentUser, isLoading } = useAuth();
  const { latestBanner, clearBanner } = useRealtime();

  const [currentView, setCurrentView] = useState<StaffView>('SERVER');
  const [authMode, setAuthMode] = useState<'LOGIN' | 'SIGNUP'>('LOGIN');

  const handleSwitchAuthMode = (mode: 'LOGIN' | 'SIGNUP') => {
    setAuthMode(mode);
  };

  // Landing: send staff to their role's default view.
  useEffect(() => {
    if (currentUser) {
      setCurrentView((prev) => {
        if (prev === 'SERVER' || prev === 'MANAGER') return prev;
        return currentUser.role === 'MANAGER' ? 'MANAGER' : 'SERVER';
      });
    }
  }, [currentUser]);

  const handleNavigate = (view: StaffView) => {
    setCurrentView(view);
  };

  // The QR customer experience lives in the `frontend-client` app. When a staff
  // member opens a table's QR from the staff app, hand off to that app in a new tab.
  const CLIENT_APP_URL = (import.meta.env.VITE_CLIENT_APP_URL || 'http://localhost:3000') as string;
  const handleOpenTableClient = (restaurantId: string, tableId: string, qrToken?: string) => {
    const params = new URLSearchParams({ restaurant: restaurantId, table: tableId });
    if (qrToken) params.set('token', qrToken);
    window.open(`${CLIENT_APP_URL}?${params.toString()}`, '_blank', 'noopener,noreferrer');
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="text-slate-400">Chargement...</div>
      </div>
    );
  }

  const needsAuth = !currentUser;
  const managerDenied = currentView === 'MANAGER' && currentUser && currentUser.role !== 'MANAGER';

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans selection:bg-amber-400 selection:text-slate-950">
      {!needsAuth ? (
        <>
          <StaffNavbar currentView={currentView} onNavigate={handleNavigate} onSwitchAuthMode={handleSwitchAuthMode} />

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
            {currentView === 'SERVER' && (
              <Suspense fallback={<div className="min-h-screen bg-slate-100 flex items-center justify-center text-slate-400">Chargement de l'espace Serveur...</div>}>
                <ServerView onOpenTableClient={handleOpenTableClient} />
              </Suspense>
            )}

            {currentView === 'MANAGER' &&
              (managerDenied ? (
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
              ))}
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
        <StaffApp />
      </RealtimeProvider>
    </AuthProvider>
  );
}