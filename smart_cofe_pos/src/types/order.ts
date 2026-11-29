import { LocalizedText } from './locale';

export type OrderStatus =
  | 'RECEIVED'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'READY'
  | 'COMPLETED'
  | 'CANCELLED';

export type OrderItemStatus =
  | 'PENDING'
  | 'PREPARING'
  | 'READY'
  | 'CANCELLED';

export type ProductionStation = 'BARISTA' | 'KITCHEN' | 'BAKERY';

export type OrderPriority = 'NORMAL' | 'HIGH' | 'URGENT';

export type OrderType = 'DINE_IN' | 'TAKEAWAY';

export type AllowedAction =
  | 'CONFIRM'
  | 'START_PREPARING'
  | 'MARK_READY'
  | 'COMPLETE'
  | 'CANCEL'
  | 'PRINT_RECEIPT';

export interface OrderItemCustomization {
  groupId: string;
  groupCode: string;
  groupName: LocalizedText;
  optionId: string;
  optionCode: string;
  optionName: LocalizedText;
  priceDelta: number;
}

export interface OrderItem {
  id: string;
  productId: string;
  productSku: string;
  productName: LocalizedText;
  station: ProductionStation;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  customizations: OrderItemCustomization[];
  customerNotes?: string;
  status: OrderItemStatus;
  preparedAt?: string;
  readyAt?: string;
}

export interface OrderTimelineEvent {
  status: OrderStatus;
  timestamp: string;
  actorName: string;
  station?: ProductionStation;
  notes?: string;
}

export interface CustomerSummary {
  id?: string;
  name: string;
  phone?: string;
  isGuest: boolean;
  memberTier?: string;
  loyaltyPoints?: number;
}

export interface Order {
  id: string;
  orderNumber: string; // e.g. "SB-104"
  storeId: string;
  storeCode: string;
  orderType: OrderType;
  tableNumber?: string;
  pickupTime?: string;
  status: OrderStatus;
  priority: OrderPriority;
  customer: CustomerSummary;
  items: OrderItem[];
  subtotal: number;
  discountAmount: number;
  appliedPromotionCode?: string;
  taxAmount: number;
  roundingAmount: number;
  totalAmount: number;
  currencyCode: string;
  paymentId?: string;
  paymentStatus: 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED' | 'REFUNDED';
  cashierId: string;
  cashierName: string;
  createdAt: string;
  confirmedAt?: string;
  readyAt?: string;
  completedAt?: string;
  timeline: OrderTimelineEvent[];
  allowedActions: AllowedAction[];
  specialInstructions?: string;
}
