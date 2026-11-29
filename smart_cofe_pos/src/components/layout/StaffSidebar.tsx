import React from 'react';
import {
  CreditCard,
  Coffee,
  Utensils,
  Cake,
  LayoutDashboard,
  CheckCircle,
  Clock,
  Boxes,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../lib/i18n/locale-provider';

export type WorkspaceView =
  | 'pos'
  | 'barista'
  | 'kitchen'
  | 'bakery'
  | 'production'
  | 'ready'
  | 'orders'
  | 'inventory'
  | 'profile';

export interface BadgeCounts {
  barista?: number;
  kitchen?: number;
  bakery?: number;
  ready?: number;
}

interface StaffSidebarProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  badgeCounts?: BadgeCounts;
}

export const StaffSidebar: React.FC<StaffSidebarProps> = ({
  activeView,
  onSelectView,
  badgeCounts = {} as BadgeCounts,
}) => {
  const { user, can } = useAuth();
  const { t } = useLocale();

  const navItems: Array<{
    id: WorkspaceView;
    label: string;
    icon: React.ReactNode;
    allowed: boolean;
    badgeCount?: number;
  }> = [
    {
      id: 'pos',
      label: t('nav.pos'),
      icon: <CreditCard className="w-5 h-5" />,
      allowed: can('pos:access'),
    },
    {
      id: 'barista',
      label: t('nav.barista'),
      icon: <Coffee className="w-5 h-5" />,
      allowed: can('barista:queue-read'),
      badgeCount: badgeCounts.barista,
    },
    {
      id: 'kitchen',
      label: t('nav.kitchen'),
      icon: <Utensils className="w-5 h-5" />,
      allowed: can('kitchen:queue-read'),
      badgeCount: badgeCounts.kitchen,
    },
    {
      id: 'bakery',
      label: t('nav.bakery'),
      icon: <Cake className="w-5 h-5" />,
      allowed: can('bakery:queue-read'),
      badgeCount: badgeCounts.bakery,
    },
    {
      id: 'production',
      label: t('nav.production'),
      icon: <LayoutDashboard className="w-5 h-5" />,
      allowed: can('order:read-store') || user?.role === 'STORE_MANAGER' || user?.role === 'SUPER_ADMIN',
    },
    {
      id: 'ready',
      label: t('nav.ready'),
      icon: <CheckCircle className="w-5 h-5" />,
      allowed: can('order:read'),
      badgeCount: badgeCounts.ready,
    },
    {
      id: 'orders',
      label: t('nav.orders'),
      icon: <Clock className="w-5 h-5" />,
      allowed: can('order:read'),
    },
    {
      id: 'inventory',
      label: t('nav.inventory'),
      icon: <Boxes className="w-5 h-5" />,
      allowed: can('inventory:read'),
    },
    {
      id: 'profile',
      label: t('nav.profile'),
      icon: <UserCheck className="w-5 h-5" />,
      allowed: true,
    },
  ];

  return (
    <aside className="hidden lg:flex flex-col w-64 bg-sidebar text-sidebar-foreground border-r border-sidebar-border shrink-0 h-[calc(100vh-57px)] sticky top-[57px] justify-between p-3 select-none">
      <div className="space-y-1 overflow-y-auto">
        <div className="px-3 py-1.5 mb-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-sidebar-foreground/50">
            Workspaces
          </span>
        </div>

        {navItems
          .filter((item) => item.allowed)
          .map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring ${
                  isActive
                    ? 'bg-sidebar-primary text-sidebar-primary-foreground shadow-xs font-bold'
                    : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={isActive ? 'text-sidebar-primary-foreground' : 'text-sidebar-foreground/60'}>
                    {item.icon}
                  </div>
                  <span>{item.label}</span>
                </div>

                {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      isActive
                        ? 'bg-sidebar-primary-foreground/20 text-sidebar-primary-foreground'
                        : 'bg-primary/15 text-primary'
                    }`}
                  >
                    {item.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
      </div>

      {/* Staff footer info */}
      <div className="p-3 bg-sidebar-accent text-sidebar-accent-foreground rounded-xl border border-sidebar-border text-xs space-y-1">
        <div className="flex items-center justify-between">
          <span className="font-bold text-sidebar-foreground">{user?.name}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-primary/15 text-primary font-bold">
            {user ? t(`role.${user.role}`) : ''}
          </span>
        </div>
        <p className="text-[11px] text-sidebar-foreground/60 truncate">{user?.staffCode} • Terminal 01</p>
      </div>
    </aside>
  );
};
