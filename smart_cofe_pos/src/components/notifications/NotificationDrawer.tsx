import React from 'react';
import { Notification } from '../../types/notification';
import { useLocale } from '../../lib/i18n/locale-provider';
import { Bell, X, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

interface NotificationDrawerProps {
  isOpen: boolean;
  notifications: Notification[];
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  isOpen,
  notifications,
  onClose,
  onMarkRead,
  onMarkAllRead,
}) => {
  const { resolveText, formatDateTime, t } = useLocale();

  if (!isOpen) return null;

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const getNotificationIcon = (type: Notification['type']) => {
    switch (type) {
      case 'ORDER_DELAYED':
      case 'LOW_STOCK':
      case 'PAYMENT_ALERT':
        return <AlertTriangle className="w-4 h-4 text-destructive" />;
      case 'ORDER_NEW':
        return <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      default:
        return <Info className="w-4 h-4 text-primary" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-md bg-card text-card-foreground h-full shadow-2xl flex flex-col justify-between border-l border-border">
        {/* Drawer Header */}
        <div className="p-4 bg-muted/60 border-b border-border flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-primary" />
            <h3 className="font-bold text-base text-foreground">{t('nav.notifications')}</h3>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-destructive text-destructive-foreground text-xs font-bold">
                {unreadCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="text-xs text-primary hover:underline font-semibold"
              >
                Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {notifications.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-muted-foreground">
              <Bell className="w-10 h-10 stroke-1 mb-2 opacity-30" />
              <p className="font-bold text-sm text-foreground/80">No notifications</p>
            </div>
          ) : (
            notifications.map((notif) => {
              const title = resolveText(notif.title);
              const message = resolveText(notif.body);

              return (
                <div
                  key={notif.id}
                  onClick={() => onMarkRead(notif.id)}
                  className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
                    !notif.isRead
                      ? 'bg-primary/10 border-primary/30 shadow-2xs'
                      : 'bg-card border-border hover:bg-muted'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-xl bg-card border border-border shadow-2xs shrink-0 mt-0.5">
                      {getNotificationIcon(notif.type)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <h5 className="font-bold text-xs text-foreground truncate">{title}</h5>
                        {!notif.isRead && (
                          <span className="w-2 h-2 rounded-full bg-destructive shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{message}</p>
                      <span className="text-[10px] text-muted-foreground/60 mt-1 block">
                        {formatDateTime(notif.timestamp)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-muted/60 border-t border-border flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold"
          >
            {t('action.close')}
          </button>
        </div>
      </div>
    </div>
  );
};
