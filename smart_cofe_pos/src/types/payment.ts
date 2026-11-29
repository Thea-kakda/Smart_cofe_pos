export type PaymentMethodType = 'CASH' | 'KHQR' | 'CARD' | 'WALLET' | 'OTHER';

export type PaymentStatus =
  | 'PENDING'
  | 'PAID'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'REFUNDED'
  | 'PARTIALLY_REFUNDED';

export interface CashTender {
  currencyCode: 'USD' | 'KHR' | 'VND' | 'IDR';
  amountTendered: number;
  exchangeRate: number; // exchange rate to store primary currency
  tenderInStoreCurrency: number;
  changeDueStoreCurrency: number;
  changeDueTenderCurrency?: number;
}

export interface KhqrPaymentData {
  md5: string;
  qrString: string;
  merchantName: string;
  terminalId: string;
  amount: number;
  currency: string;
  expiresAt: string;
  deeplinkUrl?: string;
}

export interface Payment {
  id: string;
  orderId: string;
  orderNumber: string;
  method: PaymentMethodType;
  status: PaymentStatus;
  amount: number;
  currencyCode: string;
  paymentReference: string;
  cashTender?: CashTender;
  khqrData?: KhqrPaymentData;
  cardLast4?: string;
  createdAt: string;
  paidAt?: string;
  failureReason?: string;
}
