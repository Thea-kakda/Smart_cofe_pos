import { OrderItemStatus, OrderStatus, ProductionStation } from './order';

export type RealtimeEventType =
  | 'ORDER_CREATED'
  | 'ORDER_CONFIRMED'
  | 'ORDER_UPDATED'
  | 'ORDER_CANCELLED'
  | 'ORDER_ITEM_PREPARING'
  | 'ORDER_ITEM_READY'
  | 'ORDER_READY'
  | 'ORDER_COMPLETED'
  | 'INVENTORY_LOW_STOCK'
  | 'NOTIFICATION_DISPATCHED';

export type RealtimeConnectionStatus = 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED' | 'RECONNECTING' | 'POLLING_FALLBACK';

export interface RealtimeEvent {
  eventType: RealtimeEventType;
  eventId: string;
  storeId: string;
  orderId?: string;
  orderNumber?: string;
  itemId?: string;
  station?: ProductionStation;
  status?: OrderStatus | OrderItemStatus;
  timestamp: string;
  payload?: Record<string, unknown>;
}
