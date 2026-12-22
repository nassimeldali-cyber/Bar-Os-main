import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../lib/i18n';
import { Beer, Eye, EyeOff, Mail, Lock, User } from 'lucide-react';
import { Card, Input, Button } from '../ui';

interface SignupPageProps {
  onSwitchToLogin: () => void;
}

export const SignupPage: React.FC<SignupPageProps> = ({ onSwitchToLogin }) => {
  const { signUp, isLoading } = useAuth();
  const { t, locale, setLocale } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess(false);

    if (password.length < 6) {
      setError(t('auth.passwordMin'));
      return;
    }

    const result = await signUp(email, password, fullName);
    if (result) setSuccess(true);
    else setError(t('auth.signupError'));
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-indigo-500/10 blur-3xl" />
        <div className="absolute -bottom-40 -right-32 w-96 h-96 rounded-full bg-amber-500/10 blur-3xl" />
      </div>

      {/* Language switcher */}
      <div className="absolute top-4 right-4 z-10 flex items-center gap-1 bg-slate-900/80 border border-slate-800 rounded-xl p-1 backdrop-blur-sm">
        {(['fr', 'ar', 'en'] as const).map((l) => (
          <button
            key={l}
            onClick={() => setLocale(l)}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition ${
              locale === l ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
            aria-label={l.toUpperCase()}
          >
            {l.toUpperCase()}
          </button>
        ))}
      </div>

      <div className="w-full max-w-sm relative">
        <Card padded={false} className="overflow-hidden shadow-2xl">
          <div className="bg-slate-900 p-6 text-center border-b border-slate-800">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-300 flex items-center justify-center mx-auto mb-3 shadow-lg shadow-amber-500/20">
              <Beer className="w-7 h-7 text-slate-950" />
            </div>
            <h1 className="text-xl font-extrabold text-white tracking-tight">{t('auth.title')}</h1>
            <p className="text-xs text-slate-400 mt-1">{t('auth.signupSubtitle')}</p>
          </div>

          <div className="p-6">
            {error && (
              <div role="alert" className="mb-4 p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-red-300 text-xs text-center">
                {error}
              </div>
            )}
            {success && (
              <div role="status" className="mb-4 p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-300 text-xs text-center">
                {t('auth.signupSuccess')}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label={t('auth.fullName')}
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jean Dupont"
                required
                autoComplete="name"
                icon={<User className="w-4 h-4" />}
              />
              <Input
                label={t('auth.email')}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@exemple.com"
                required
                autoComplete="email"
                icon={<Mail className="w-4 h-4" />}
              />
              <Input
                label={t('auth.password')}
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                minLength={6}
                autoComplete="new-password"
                icon={<Lock className="w-4 h-4" />}
                hint={t('auth.passwordMin')}
                trailing={
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 transition"
                    aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                }
              />
              <Button type="submit" size="lg" fullWidth loading={isLoading}>
                {isLoading ? t('common.loading') : t('auth.signup')}
              </Button>
            </form>

            <div className="mt-6 text-center">
              <p className="text-xs text-slate-500">
                {t('auth.hasAccount')}{' '}
                <button
                  onClick={onSwitchToLogin}
                  className="text-amber-500 hover:text-amber-400 font-semibold transition"
                >
                  {t('auth.login')}
                </button>
              </p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};
