import { LocalizedText } from './locale';
import { CustomerSummary, OrderItemCustomization, OrderType, ProductionStation } from './order';

export interface CartItem {
  cartItemId: string;
  productId: string;
  productSku: string;
  productName: LocalizedText;
  /**
   * Variant label straight from the backend cart snapshot (Slice 4B.1). The
   * cart must display THIS, never a locally remembered selection label.
   */
  variantName?: string;
  imageUrl: string;
  station: ProductionStation;
  baseUnitPrice: number;
  unitPrice: number; // base + customizations
  quantity: number;
  lineTotal: number;
  customizations: OrderItemCustomization[];
  customerNotes?: string;
}

export interface CartTotals {
  itemCount: number;
  subtotal: number;
  discount: number;
  tax: number;
  rounding: number;
  total: number;
  currencyCode: string;
}

/**
 * Advisory promotion quote for the server-owned cart. Never authoritative:
 * checkout reserves the promotion and re-prices the order server-side.
 */
export interface PromotionQuoteView {
  code: string;
  name: string | null;
  eligible: boolean;
  reasonCode: string | null;
  eligibleSubtotal: number;
  discountAmount: number;
  currencyCode: string;
  /** True once the cart changed after this quote; must be re-applied. */
  stale: boolean;
}

export interface Cart {
  id: string;
  storeId: string;
  orderType: OrderType;
  tableNumber?: string;
  pickupTime?: string;
  customer: CustomerSummary;
  items: CartItem[];
  promotionCode?: string;
  promotionDiscountPercent?: number;
  totals: CartTotals;
  updatedAt: string;
}
