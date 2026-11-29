import React from 'react';
import { OrderItemStatus, OrderPriority, OrderStatus } from '../../types/order';
import { useLocale } from '../../lib/i18n/locale-provider';
import { Clock, CheckCircle2, Flame, AlertTriangle, XCircle, CheckCheck } from 'lucide-react';

interface OrderStatusBadgeProps {
  status: OrderStatus | OrderItemStatus;
  isItem?: boolean;
  size?: 'sm' | 'md';
}

export const OrderStatusBadge: React.FC<OrderStatusBadgeProps> = ({ status, isItem = false, size = 'md' }) => {
  const { t } = useLocale();

  const getStyle = () => {
    switch (status) {
      case 'RECEIVED':
      case 'PENDING':
        return {
          icon: <Clock className={size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />,
          label: isItem ? t('itemStatus.PENDING') : t('status.RECEIVED'),
          classes: 'bg-muted text-muted-foreground border-border font-medium',
        };
      case 'CONFIRMED':
        return {
          icon: <CheckCircle2 className={size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />,
          label: t('status.CONFIRMED'),
          classes: 'bg-primary/15 text-primary border-primary/30 font-semibold',
        };
      case 'PREPARING':
        return {
          icon: <Flame className={`${size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-primary animate-pulse`} />,
          label: isItem ? t('itemStatus.PREPARING') : t('status.PREPARING'),
          classes: 'bg-primary/20 text-foreground border-primary/40 font-semibold',
        };
      case 'READY':
        return {
          icon: <CheckCircle2 className={size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />,
          label: isItem ? t('itemStatus.READY') : t('status.READY'),
          classes: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 font-bold',
        };
      case 'COMPLETED':
        return {
          icon: <CheckCheck className={size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />,
          label: t('status.COMPLETED'),
          classes: 'bg-muted/80 text-muted-foreground border-border',
        };
      case 'CANCELLED':
        return {
          icon: <XCircle className={size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />,
          label: isItem ? t('itemStatus.CANCELLED') : t('status.CANCELLED'),
          classes: 'bg-destructive/15 text-destructive border-destructive/30 font-semibold',
        };
      default:
        return {
          icon: <Clock className={size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />,
          label: status,
          classes: 'bg-muted text-muted-foreground border-border',
        };
    }
  };

  const current = getStyle();
  const pad = size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-medium whitespace-nowrap leading-none ${pad} ${current.classes}`}
    >
      {current.icon}
      <span>{current.label}</span>
    </span>
  );
};

export const OrderPriorityBadge: React.FC<{ priority: OrderPriority }> = ({ priority }) => {
  const { t } = useLocale();

  if (priority === 'NORMAL') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-muted text-muted-foreground border border-border">
        <span>{t('priority.NORMAL')}</span>
      </span>
    );
  }

  if (priority === 'URGENT') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-destructive text-destructive-foreground border border-destructive/80 shadow-xs animate-pulse">
        <AlertTriangle className="w-3.5 h-3.5" />
        <span>{t('priority.URGENT')}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40 shadow-xs">
      <AlertTriangle className="w-3 h-3" />
      <span>{t('priority.HIGH')}</span>
    </span>
  );
};
