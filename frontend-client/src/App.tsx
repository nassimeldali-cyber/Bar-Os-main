/**
 * BarLounge Client App (frontend-client)
 *
 * Customer-facing web app: the QR-table ordering experience (scan table -> menu
 * -> order -> bill). The SERVER and MANAGER experiences live in
 * `frontend-servure-manger`.
 *
 * Guests order straight from the QR code (no account required). Auth context is
 * still mounted because RealtimeProvider relies on it; staff sign-in lives in
 * the staff app.
 */

import React, { useState, useEffect, Suspense } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { I18nProvider } from './lib/i18n';
import { RealtimeProvider, useRealtime } from './context/RealtimeContext';
import { ClientView } from './components/client/ClientView';
import { dbEngine } from './lib/dbEngine';
import { isSupabaseConfigured } from './lib/supabaseClient';
import { Bell, X } from 'lucide-react';

function MainApp() {
  const { isLoading } = useAuth();
  const { latestBanner, clearBanner } = useRealtime();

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

  // Honour QR links (?restaurant&table&token) and, in demo mode, land on the
  // first available table when no explicit QR token is present.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search);
    const urlTable = urlParams.get('table');
    const urlRestaurant = urlParams.get('restaurant');
    const urlToken = urlParams.get('token');

    if (urlToken) {
      setClientQrToken(urlToken);
      if (urlTable) setClientTableId(urlTable);
      if (urlRestaurant) setClientRestaurantId(urlRestaurant);
    } else if (urlTable && urlRestaurant && isSupabaseConfigured === false) {
      setClientTableId(urlTable);
      setClientRestaurantId(urlRestaurant);
      setClientQrToken(dbEngine.getTableById(urlTable)?.qr_token);
    } else if (isSupabaseConfigured === false) {
      const tables = dbEngine.getTables(clientRestaurantId);
      if (tables.length > 0 && !clientTableId) {
        setClientTableId(tables[0].id);
        setClientQrToken(tables[0].qr_token);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientRestaurantId]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="text-slate-400">Chargement...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans selection:bg-amber-400 selection:text-slate-950">
      <div className="flex-1">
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

        <Suspense fallback={<div className="min-h-screen bg-slate-100 flex items-center justify-center text-slate-400">Chargement du menu...</div>}>
          <ClientView
            restaurantId={clientRestaurantId}
            tableId={clientTableId}
            qrToken={clientQrToken}
            onSwitchTable={
              isSupabaseConfigured === false
                ? (newId) => {
                    setClientTableId(newId);
                    setClientQrToken(dbEngine.getTableById(newId)?.qr_token);
                  }
                : undefined
            }
          />
        </Suspense>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <AuthProvider>
        <RealtimeProvider>
          <MainApp />
        </RealtimeProvider>
      </AuthProvider>
    </I18nProvider>
  );
}