import { LocalizedText } from './locale';
import { OrderItemCustomization, OrderType } from './order';
import { CashTender, PaymentMethodType } from './payment';

export interface ReceiptItem {
  name: LocalizedText;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  customizations: OrderItemCustomization[];
  notes?: string;
}

export interface Receipt {
  id: string;
  receiptNumber: string; // e.g. "RCT-20260824-0042"
  orderId: string;
  orderNumber: string;
  storeName: LocalizedText;
  storeAddress: LocalizedText;
  storePhone: string;
  cashierName: string;
  orderType: OrderType;
  tableNumber?: string;
  issuedAt: string;
  currencyCode: string;
  items: ReceiptItem[];
  subtotal: number;
  discount: number;
  promotionCode?: string;
  taxAmount: number;
  taxRatePercent: number;
  rounding: number;
  total: number;
  paymentMethod: PaymentMethodType;
  paymentReference: string;
  cashTender?: CashTender;
  headerMessage?: LocalizedText;
  footerMessage?: LocalizedText;
}
