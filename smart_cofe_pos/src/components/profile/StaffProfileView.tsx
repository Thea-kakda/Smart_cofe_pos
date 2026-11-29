import React, { useMemo } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useStore } from '../../contexts/StoreContext';
import { useLocale } from '../../lib/i18n/locale-provider';
import { LanguageSwitcher } from '../common/LanguageSwitcher';
import { ROLE_PERMISSIONS } from '../../lib/permissions/permission-rules';
import {
  ShieldCheck,
  Globe,
  Store as StoreIcon,
  CheckCircle2,
  CalendarClock,
} from 'lucide-react';

/**
 * Staff profile. Every value shown here is sourced from the authenticated
 * account's authoritative access context (GET /users/me/access-context):
 * identity, role, resolved permissions, store assignments and the active
 * branch. The former QR "clock-in pass", live attendance status and payroll
 * cards are gone — they wrote fabricated localStorage attendance records with
 * no backend behind them. Attendance/shifts has no REST domain, so it is now an
 * explicit BACKEND API GAP statement instead of a fake timeclock.
 */
export const StaffProfileView: React.FC = () => {
  const { user } = useAuth();
  const { activeStore } = useStore();
  const { resolveText, t } = useLocale();

  const userPermissions = useMemo(
    () =>
      user ? Array.from(new Set([...(ROLE_PERMISSIONS[user.role] ?? []), ...user.permissions])) : [],
    [user],
  );

  if (!user) return null;

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in duration-200">
      {/* Staff Identity Card (real, from the access context) */}
      <div className="p-6 bg-card text-card-foreground rounded-3xl border border-border shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center font-display font-black text-2xl shadow-md">
            {user.name.charAt(0)}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display font-black text-2xl text-foreground">{user.name}</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-xs font-bold">
                {t(`role.${user.role}`)}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Staff Code: <strong className="font-mono text-foreground">{user.staffCode}</strong> • {user.username}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Status: <strong className="text-foreground">{user.status}</strong>
            </p>
          </div>
        </div>

        <div className="p-4 bg-muted/60 rounded-2xl border border-border text-xs space-y-1">
          <div className="flex items-center gap-2 text-muted-foreground font-semibold">
            <StoreIcon className="w-4 h-4 text-primary" />
            <span>Active Store:</span>
          </div>
          <p className="font-bold text-foreground">{resolveText(activeStore.name)}</p>
          <p className="text-[11px] text-muted-foreground">{activeStore.code}</p>
          {user.assignedStores.length > 0 && (
            <p className="text-[11px] text-muted-foreground mt-1">
              Assigned: {user.assignedStores.map((s) => s.storeCode).join(', ')}
            </p>
          )}
        </div>
      </div>

      {/* Language Preference Settings */}
      <div className="p-6 bg-card text-card-foreground rounded-3xl border border-border shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2.5 bg-primary/15 text-primary rounded-xl">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-base text-foreground">{t('settings.language')}</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Select your interface language. English and Khmer persist to your account; other locales stay a
              session-level preference until the backend supports them.
            </p>
          </div>
        </div>

        <LanguageSwitcher variant="settings" />
      </div>

      {/* Permissions Matrix (real, resolved server-side) */}
      <div className="p-6 bg-card text-card-foreground rounded-3xl border border-border shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2.5 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 rounded-xl">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-base text-foreground">Assigned Security Permissions</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Role-Based Access Control (RBAC) scopes resolved by the backend for your account
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-2">
          {userPermissions.map((perm) => (
            <div
              key={perm}
              className="flex items-center gap-2 p-2.5 bg-muted/60 rounded-xl border border-border text-xs text-foreground"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="font-mono text-[11px] font-semibold truncate">{perm}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Attendance & timeclock — BACKEND API GAP */}
      <div className="p-6 bg-card text-card-foreground rounded-3xl border border-dashed border-amber-500/40 shadow-xs space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2.5 bg-amber-500/15 text-amber-700 dark:text-amber-400 rounded-xl">
            <CalendarClock className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-base text-foreground">Attendance &amp; Timeclock</h3>
        </div>
        <p className="text-sm text-muted-foreground">
          BACKEND API GAP — not connected. The backend has no attendance/timeclock domain, so clock-in/out,
          worked hours and payroll cannot be shown for this account. This section is left unpopulated rather
          than simulated.
        </p>
      </div>
    </div>
  );
};
