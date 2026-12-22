import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useRealtime } from '../../context/RealtimeContext';
import { useI18n } from '../../lib/i18n';
import { NotificationDropdown } from './NotificationDropdown';
import { Beer, Bell, Volume2, LogOut, ChevronDown, Languages } from 'lucide-react';

export const StaffNavbar: React.FC = () => {
  const { currentUser, currentRestaurant, isDemoMode, logout } = useAuth();
  const { unreadCount, playChime } = useRealtime();
  const { locale, setLocale, isRTL } = useI18n();
  const [showNotifs, setShowNotifs] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  return (
    <header className="sticky top-0 z-40 bg-slate-950/95 backdrop-blur border-b border-slate-800 text-white shadow-md safe-top">
      <div className="max-w-7xl mx-auto px-3 sm:px-4 h-16 flex items-center justify-between gap-2">
        {/* Brand & Restaurant */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-300 flex items-center justify-center text-slate-950 font-black shadow-md shadow-amber-500/20 shrink-0">
            <Beer className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-slate-950" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-extrabold tracking-tight text-sm sm:text-base bg-gradient-to-r from-amber-200 to-amber-400 bg-clip-text text-transparent truncate">
                BarLounge
              </span>
              <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-slate-800 text-amber-300 border border-amber-500/30 shrink-0">
                {isDemoMode ? 'Démo' : 'Live'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block truncate">
              {currentRestaurant?.name || 'BarLounge'}
            </p>
          </div>
        </div>

        {/* Right side: Language, Sound, Notifications, Profile */}
        <div className="flex items-center gap-1.5">
          {/* Language switcher (mobile) */}
          <button
            onClick={() => setLocale(locale === 'fr' ? 'ar' : locale === 'ar' ? 'en' : 'fr')}
            className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            aria-label="Changer la langue"
          >
            <Languages className="w-4 h-4" />
          </button>

          {/* Language switcher (desktop) */}
          <div className="hidden lg:flex items-center gap-1">
            {(['fr', 'ar', 'en'] as const).map((l) => (
              <button
                key={l}
                onClick={() => setLocale(l)}
                className={`px-1.5 py-1 rounded-md text-[10px] font-bold transition ${
                  locale === l ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
                aria-label={l.toUpperCase()}
              >
                {l.toUpperCase()}
              </button>
            ))}
          </div>

          <button
            onClick={playChime}
            aria-label="Tester le carillon"
            className="p-2 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition"
          >
            <Volume2 className="w-4 h-4" />
          </button>

          <div className="relative">
            <button
              onClick={() => setShowNotifs(!showNotifs)}
              aria-label="Notifications"
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 relative transition"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-amber-500 rounded-full animate-pulse" />
              )}
            </button>
            <NotificationDropdown isOpen={showNotifs} onClose={() => setShowNotifs(false)} />
          </div>

          <div className="relative">
            <button
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              aria-label="Menu utilisateur"
              className="flex items-center gap-2 pl-1.5 pr-2 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700/80 border border-slate-700 transition"
            >
              <div className="w-6 h-6 rounded-lg bg-amber-400/20 text-amber-300 flex items-center justify-center font-bold text-xs">
                {currentUser ? currentUser.username.slice(0, 2) : 'ST'}
              </div>
              <div className="text-left hidden md:block">
                <p className="text-xs font-bold leading-tight">{currentUser ? currentUser.username : 'Mode personnel'}</p>
                <p className="text-[10px] text-slate-400 leading-tight">
                  {currentUser?.role === 'MANAGER' ? (isRTL ? 'المدير' : 'Gérant') : isRTL ? 'الخدم' : 'Serveur'}
                </p>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {showProfileMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowProfileMenu(false)} />
                <div className="absolute right-0 top-12 w-60 bg-white text-slate-900 rounded-2xl shadow-xl border border-slate-100 z-50 p-2 animate-in fade-in duration-150">
                  <div className="px-3 py-2">
                    <p className="text-xs font-bold text-slate-900">{currentUser!.full_name}</p>
                    <p className="text-[10px] text-slate-500">
                      {currentUser!.email} • {currentUser!.role === 'MANAGER' ? (isRTL ? 'المدير' : 'Gérant') : isRTL ? 'الخدم' : 'Serveur'}
                    </p>
                  </div>
                  <div className="border-t border-slate-100 my-1 pt-1">
                    <button
                      onClick={() => {
                        logout();
                        setShowProfileMenu(false);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-red-600 hover:bg-red-50 flex items-center gap-2 transition"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      {isRTL ? 'تسجيل الخروج' : 'Déconnexion'}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};