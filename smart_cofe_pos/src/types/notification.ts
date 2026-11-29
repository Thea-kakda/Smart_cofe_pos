import { LocalizedText } from './locale';

export type NotificationSeverity = 'INFO' | 'SUCCESS' | 'WARNING' | 'CRITICAL';
export type NotificationType = 'ORDER_NEW' | 'ORDER_DELAYED' | 'PAYMENT_ALERT' | 'LOW_STOCK' | 'SYSTEM';

export interface Notification {
  id: string;
  storeId?: string;
  type: NotificationType;
  severity: NotificationSeverity;
  title: LocalizedText;
  body: LocalizedText;
  timestamp: string;
  isRead: boolean;
  actionLink?: string;
  orderId?: string;
}
