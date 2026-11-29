import React, { useState } from 'react';
import { Coffee, Loader2, LogIn } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../lib/i18n/locale-provider';
import { LanguageSwitcher } from '../common/LanguageSwitcher';

/**
 * Real credential login (Checkpoint 11). There is no staff-picker shortcut and
 * no mock session: the access token comes from POST /auth/login and the whole
 * identity/permission/branch context is subsequently loaded from the backend.
 */
export const LoginView: React.FC = () => {
  const { login, authError, isLoading, backendOffline, retryRestore } = useAuth();
  const { t } = useLocale();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    await login(email.trim(), password);
    setSubmitting(false);
  };

  const busy = submitting || isLoading;

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shadow-xs">
              <Coffee className="w-5 h-5" />
            </div>
            <div>
              <span className="font-display font-black text-sm tracking-tight text-foreground block leading-tight">
                {t('brand.name')}
              </span>
              <span className="text-[10px] text-primary font-semibold tracking-wider uppercase block">
                {t('auth.staffLoginTitle', 'Staff Point of Sale')}
              </span>
            </div>
          </div>
          <LanguageSwitcher variant="header" />
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-card border border-border rounded-3xl shadow-md p-6 space-y-4"
        >
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
              {t('auth.email', 'Email')}
            </label>
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="cashier@smartcoffee.cafe"
              className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
              {t('auth.password', 'Password')}
            </label>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          {/* Backend downtime is a connectivity state, not a credential error: 
              say so explicitly and offer one manual retry (no auto retry loops). */}
          {backendOffline && (
            <div className="p-3 bg-amber-500/15 text-amber-700 dark:text-amber-400 text-xs font-semibold rounded-xl border border-amber-500/30 flex items-start justify-between gap-2">
              <span>API server unreachable — requests are not reaching the backend. This is not a password problem.</span>
              <button
                type="button"
                onClick={retryRestore}
                disabled={busy}
                className="shrink-0 underline font-bold hover:opacity-80 disabled:opacity-50"
              >
                Retry
              </button>
            </div>
          )}

          {authError && (
            <div className="p-3 bg-destructive/15 text-destructive text-xs font-semibold rounded-xl border border-destructive/30">
              {authError}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !email || !password}
            className="w-full py-3 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm shadow-md transition-all disabled:opacity-50 flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
            <span>{t('auth.loginButton', 'Sign in')}</span>
          </button>

          <p className="text-[10px] text-muted-foreground text-center leading-relaxed">
            {t(
              'auth.loginNote',
              'Your role, permissions and accessible branches are resolved by the server after sign-in.',
            )}
          </p>
        </form>
      </div>
    </div>
  );
};
