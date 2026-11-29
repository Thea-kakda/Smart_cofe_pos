import React, { useState, useRef, useEffect } from 'react';
import { Coffee, Bell, ChevronDown, LogOut } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../lib/i18n/locale-provider';
import { LanguageSwitcher } from '../common/LanguageSwitcher';
import { ThemeSwitcher } from '../common/ThemeSwitcher';
import { ActiveStoreSelector } from '../common/ActiveStoreSelector';
import { RealtimeConnectionBadge } from '../common/RealtimeConnectionBadge';

interface StaffHeaderProps {
  onOpenNotifications: () => void;
  unreadCount?: number;
  onNavigateToWorkspace?: (workspace: string) => void;
}

export const StaffHeader: React.FC<StaffHeaderProps> = ({
  onOpenNotifications,
  unreadCount = 0,
  onNavigateToWorkspace,
}) => {
  const { user, logout } = useAuth();
  const { t } = useLocale();
  const [isAccountDropdownOpen, setIsAccountDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsAccountDropdownOpen(false);
      }
    };
    if (isAccountDropdownOpen) document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isAccountDropdownOpen]);

  const handleLogout = async () => {
    setIsAccountDropdownOpen(false);
    await logout();
  };

  return (
    <header className="sticky top-0 z-40 bg-card/95 backdrop-blur-md border-b border-border px-4 py-2.5 shadow-2xs">
      <div className="max-w-[1920px] mx-auto flex items-center justify-between gap-3">
        {/* Left: Brand & Store */}
        <div className="flex items-center gap-3 md:gap-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shadow-xs">
              <Coffee className="w-5 h-5" />
            </div>
            <div className="hidden lg:block">
              <span className="font-display font-black text-sm tracking-tight text-foreground block leading-tight">
                {t('brand.name')}
              </span>
              <span className="text-[10px] text-primary font-semibold tracking-wider uppercase block">
                {t('brand.tagline')}
              </span>
            </div>
          </div>

          <div className="hidden sm:block h-6 w-px bg-border" />

          {/* Active Store Switcher */}
          <ActiveStoreSelector />
        </div>

        {/* Right: Realtime status, Language Switcher, Theme Switcher, Notifications, Quick Role Switcher */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Real-time Badge */}
          <RealtimeConnectionBadge />

          {/* Theme Switcher */}
          <ThemeSwitcher variant="header" />

          {/* Language Switcher */}
          <LanguageSwitcher variant="header" />

          {/* Notifications Button */}
          <button
            type="button"
            onClick={onOpenNotifications}
            className="relative p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="View notifications"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 w-4 h-4 bg-destructive text-destructive-foreground rounded-full text-[10px] font-bold flex items-center justify-center shadow-xs animate-pulse">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {/* Signed-in Staff Account (real session — no mock user switcher) */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setIsAccountDropdownOpen(!isAccountDropdownOpen)}
              className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-xl bg-muted/60 hover:bg-muted border border-border transition-all text-xs font-semibold text-foreground"
              title={t('auth.accountMenu', 'Signed-in staff account')}
            >
              <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold">
                {user?.name.charAt(0) || 'U'}
              </div>
              <div className="text-left hidden md:block">
                <p className="leading-tight font-bold text-foreground max-w-[110px] truncate">{user?.name}</p>
                <p className="text-[10px] text-primary font-medium leading-none mt-0.5">
                  {user ? t(`role.${user.role}`) : 'Staff'}
                </p>
              </div>
              <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${isAccountDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {isAccountDropdownOpen && (
              <div className="absolute right-0 mt-1.5 w-64 rounded-2xl bg-popover border border-border shadow-xl py-2 z-50 text-popover-foreground">
                <div className="px-3 py-2 border-b border-border">
                  <p className="text-xs font-bold text-foreground">{user?.name}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">{user?.username}</p>
                  <p className="text-[10px] text-primary font-semibold mt-0.5">
                    {user ? t(`role.${user.role}`) : ''}
                    {user && user.assignedStores.length === 1 ? ` • ${user.assignedStores[0].storeName}` : ''}
                  </p>
                </div>

                <div className="border-t border-border pt-1 mt-1 px-2">
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full px-2.5 py-1.5 text-left text-xs font-semibold text-destructive hover:bg-destructive/10 rounded-lg flex items-center gap-2"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t('nav.logout')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
