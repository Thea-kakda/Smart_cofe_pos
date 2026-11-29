import React from 'react';
import {
  CreditCard,
  Coffee,
  Utensils,
  Cake,
  LayoutDashboard,
  Clock,
  Boxes,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../lib/i18n/locale-provider';
import { WorkspaceView, BadgeCounts } from './StaffSidebar';

interface MobileStaffNavigationProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  badgeCounts?: BadgeCounts;
}

export const MobileStaffNavigation: React.FC<MobileStaffNavigationProps> = ({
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
    <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-card border-t border-border px-2 py-1.5 shadow-lg flex items-center justify-around overflow-x-auto text-card-foreground">
      {navItems
        .filter((i) => i.allowed)
        .map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`flex flex-col items-center justify-center p-1.5 min-w-[56px] rounded-xl transition-all relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isActive ? 'text-primary font-bold bg-primary/15' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <div className="relative">
                {item.icon}
                {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                  <span className="absolute -top-1 -right-2 px-1.5 py-0.2 bg-destructive text-destructive-foreground rounded-full text-[9px] font-bold">
                    {item.badgeCount}
                  </span>
                )}
              </div>
              <span className="text-[10px] truncate max-w-[65px] mt-0.5">{item.label}</span>
            </button>
          );
        })}
    </nav>
  );
};
