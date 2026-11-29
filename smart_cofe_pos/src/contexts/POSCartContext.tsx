import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { CartItem, CartTotals, PromotionQuoteView } from '../types/cart';
import { CustomerSummary, OrderType } from '../types/order';
import { CustomizationGroup, CustomizationOption, Product } from '../types/product';
import { cartApi } from '../lib/api/api-client';
import { buildCustomizationPayload } from '../lib/cart/sugar-selection';
import {
  activePromotionCode,
  cartFingerprint,
  createPromotionApplyGate,
  markQuoteStale,
  toPromotionView,
} from '../lib/cart/promotion';
import { promotionErrorKey } from '../lib/cart/promotion-ui';
import type { ServerCart } from '../lib/api/adapters';
import { useStore } from './StoreContext';

interface AddToCartParams {
  product: Product;
  quantity: number;
  selectedOptions: CustomizationOption[];
  customizationGroups: CustomizationGroup[];
  customerNotes?: string;
  /** Slice 4B: chosen variant UUID from product details; null = no variant. */
  variantId?: string | null;
}

interface POSCartContextType {
  /** Server cart id — required by checkout. Null until the backend cart exists. */
  cartId: string | null;
  cartItems: CartItem[];
  customer: CustomerSummary;
  orderType: OrderType;
  tableNumber: string;
  pickupTime: string;
  promotionCode: string;
  specialInstructions: string;
  totals: CartTotals;
  isLoadingQuote: boolean;
  /** Advisory promotion quote; null until the cashier applies a code. */
  promotion: PromotionQuoteView | null;
  isPromotionLoading: boolean;
  /** Localized key (never raw text) for a quote transport failure. */
  promotionErrorKey: string | null;
  /** Code sent with checkout — only an eligible, non-stale quote qualifies. */
  checkoutPromotionCode: string | null;
  /** Last cart-operation failure, surfaced verbatim from the backend. */
  cartError: string | null;
  addToCart: (params: AddToCartParams) => Promise<boolean>;
  updateCartItemQuantity: (cartItemId: string, delta: number) => Promise<void>;
  removeCartItem: (cartItemId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  setCustomer: (customer: CustomerSummary) => void;
  setOrderType: (type: OrderType) => void;
  setTableNumber: (table: string) => void;
  setPickupTime: (time: string) => void;
  setPromotionCode: (code: string) => void;
  setSpecialInstructions: (notes: string) => void;
  applyPromotion: (code: string) => Promise<boolean>;
  removePromotion: () => void;
  /** A checkout-time rejection invalidates the quote; the cashier must re-apply. */
  invalidatePromotion: () => void;
  resetCart: () => Promise<void>;
}

const DEFAULT_TOTALS: CartTotals = {
  itemCount: 0,
  subtotal: 0,
  discount: 0,
  tax: 0,
  rounding: 0,
  total: 0,
  currencyCode: 'USD',
};

const EMPTY_CART: ServerCart = { cartId: '', items: [], totals: DEFAULT_TOTALS };

const POSCartContext = createContext<POSCartContextType | null>(null);

/**
 * Server-authoritative POS cart (Checkpoint 11). The cart lives on the backend
 * keyed by (cashier user, branch): every mutation re-renders the full CartResponse
 * the server returns. Prices, tax and totals are NEVER computed in the browser —
 * even the unit price shown on a line comes straight from the response.
 */
export const POSCartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { activeStore } = useStore();
  const [serverCart, setServerCart] = useState<ServerCart>(EMPTY_CART);
  const [customer, setCustomer] = useState<CustomerSummary>({ name: 'Walk-in Guest', isGuest: true });
  const [orderType, setOrderType] = useState<OrderType>('DINE_IN');
  const [tableNumber, setTableNumber] = useState<string>('T-01');
  const [pickupTime, setPickupTime] = useState<string>('Immediate');
  const [promotionCode, setPromotionCode] = useState<string>('');
  const [specialInstructions, setSpecialInstructions] = useState<string>('');
  const [isLoadingQuote, setIsLoadingQuote] = useState(true);
  const [cartError, setCartError] = useState<string | null>(null);
  const [promotion, setPromotion] = useState<PromotionQuoteView | null>(null);
  const [isPromotionLoading, setIsPromotionLoading] = useState(false);
  const [promotionFailureKey, setPromotionFailureKey] = useState<string | null>(null);
  // In-flight guard so a double click cannot issue two quotes.
  const promotionGate = useRef(createPromotionApplyGate());
  // Identifier-only cart identity captured when the current quote was made.
  const promotionFingerprintRef = useRef<string | null>(null);
  // Guards against an older branch's cart response overwriting the new branch.
  const storeRef = useRef(activeStore.id);
  storeRef.current = activeStore.id;

  const fingerprintOf = useCallback(
    (cart: ServerCart) =>
      cartFingerprint({
        cartId: cart.cartId,
        items: cart.items.map((i) => ({
          cartItemId: i.cartItemId,
          productId: i.productId,
          quantity: i.quantity,
          optionIds: i.customizations.map((c) => c.optionId),
        })),
      }),
    [],
  );

  const applyCart = useCallback(
    (cart: ServerCart) => {
      setServerCart(cart);
      // Invalidate the advisory quote only when the cart identity actually
      // changed; an unchanged reload keeps the quote valid.
      setPromotion((prev) => {
        if (!prev) return prev;
        const quoted = promotionFingerprintRef.current;
        if (quoted && quoted === fingerprintOf(cart)) return prev;
        return markQuoteStale(prev);
      });
    },
    [fingerprintOf],
  );

  const loadCart = useCallback(async () => {
    setIsLoadingQuote(true);
    setCartError(null);
    setPromotion(null);
    setPromotionFailureKey(null);
    promotionFingerprintRef.current = null;
    try {
      const res = await cartApi.getCurrentCart(activeStore.id);
      if (storeRef.current === activeStore.id) applyCart(res.data);
    } catch (err) {
      setCartError(err instanceof Error ? err.message : 'Failed to load the server cart.');
    } finally {
      setIsLoadingQuote(false);
    }
  }, [activeStore.id, applyCart]);

  // Load (or resume) the persistent server cart whenever the branch changes.
  useEffect(() => {
    void loadCart();
  }, [loadCart]);

  const addToCart = useCallback(
    async (params: AddToCartParams): Promise<boolean> => {
      const { product, quantity, selectedOptions, customerNotes, variantId } = params;
      const customizations = buildCustomizationPayload(params.customizationGroups, selectedOptions);
      setCartError(null);
      try {
        const res = await cartApi.addItem({
          storeId: activeStore.id,
          productId: product.id,
          variantId: variantId ?? null,
          quantity,
          note: customerNotes,
          customizations,
        });
        if (storeRef.current === activeStore.id) applyCart(res.data);
        return true;
      } catch (err) {
        setCartError(err instanceof Error ? err.message : 'Failed to add item to cart.');
        return false;
      }
    },
    [activeStore.id, applyCart],
  );

  const updateCartItemQuantity = useCallback(
    async (cartItemId: string, delta: number): Promise<void> => {
      const item = serverCart.items.find((i) => i.cartItemId === cartItemId);
      if (!item || !serverCart.cartId) return;
      const target = item.quantity + delta;
      setCartError(null);
      try {
        const res =
          target <= 0
            ? await cartApi.removeItem(serverCart.cartId, cartItemId)
            : await cartApi.updateItemQuantity(serverCart.cartId, cartItemId, target);
        if (storeRef.current === activeStore.id) applyCart(res.data);
      } catch (err) {
        setCartError(err instanceof Error ? err.message : 'Failed to update cart item.');
      }
    },
    [serverCart, activeStore.id, applyCart],
  );

  const removeCartItem = useCallback(
    async (cartItemId: string): Promise<void> => {
      if (!serverCart.cartId) return;
      setCartError(null);
      try {
        const res = await cartApi.removeItem(serverCart.cartId, cartItemId);
        if (storeRef.current === activeStore.id) applyCart(res.data);
      } catch (err) {
        setCartError(err instanceof Error ? err.message : 'Failed to remove cart item.');
      }
    },
    [serverCart.cartId, activeStore.id, applyCart],
  );

  const clearCart = useCallback(async (): Promise<void> => {
    setPromotionCode('');
    setPromotion(null);
    setPromotionFailureKey(null);
    promotionFingerprintRef.current = null;
    if (serverCart.cartId) {
      try {
        const res = await cartApi.clearCart(serverCart.cartId);
        if (storeRef.current === activeStore.id) applyCart(res.data);
        return;
      } catch (err) {
        setCartError(err instanceof Error ? err.message : 'Failed to clear the cart.');
      }
    }
    setServerCart({ ...EMPTY_CART, totals: { ...DEFAULT_TOTALS, currencyCode: activeStore.currencyCode } });
  }, [serverCart.cartId, activeStore.currencyCode, applyCart]);

  /**
   * Advisory quote against the server-owned cart (Phase B3). The result never
   * becomes a client discount: checkout revalidates and reserves the promotion
   * authoritatively. A quote failure is surfaced only as a localized key.
   */
  const applyPromotion = useCallback(
    async (rawCode: string): Promise<boolean> => {
      const code = rawCode.trim();
      if (!code || !promotionGate.current.tryStart()) return false;
      setPromotionFailureKey(null);
      setIsPromotionLoading(true);
      try {
        const res = await cartApi.quotePromotion({ storeId: activeStore.id, promotionCode: code });
        if (storeRef.current !== activeStore.id) return false;
        setPromotion(toPromotionView(res.data, code));
        promotionFingerprintRef.current = fingerprintOf(serverCart);
        setPromotionCode(code);
        return res.data.eligible;
      } catch (err) {
        setPromotion(null);
        promotionFingerprintRef.current = null;
        setPromotionFailureKey(promotionErrorKey(err));
        return false;
      } finally {
        setIsPromotionLoading(false);
        promotionGate.current.finish();
      }
    },
    [activeStore.id, fingerprintOf, serverCart],
  );

  const removePromotion = useCallback(() => {
    setPromotion(null);
    setPromotionFailureKey(null);
    setPromotionCode('');
    promotionFingerprintRef.current = null;
  }, []);

  const invalidatePromotion = useCallback(() => {
    setPromotion((prev) => markQuoteStale(prev));
  }, []);

  const resetCart = useCallback(async (): Promise<void> => {
    setPromotionCode('');
    setPromotion(null);
    setPromotionFailureKey(null);
    promotionFingerprintRef.current = null;
    setCustomer({ name: 'Walk-in Guest', isGuest: true });
    setOrderType('DINE_IN');
    setTableNumber('T-01');
    setSpecialInstructions('');
    // The just-paid cart is CHECKED_OUT on the server, so clearing it via
    // DELETE would 409 ("Cart is not active"). Drop the local reference and
    // reload — the backend lazily provisions a fresh ACTIVE cart for the next
    // ticket (GET /carts/current creates one when none is active).
    setServerCart({ ...EMPTY_CART, totals: { ...DEFAULT_TOTALS, currencyCode: activeStore.currencyCode } });
    await loadCart();
  }, [activeStore.currencyCode, loadCart]);

  return (
    <POSCartContext.Provider
      value={{
        cartId: serverCart.cartId || null,
        cartItems: serverCart.items,
        customer,
        orderType,
        tableNumber,
        pickupTime,
        promotionCode,
        specialInstructions,
        totals: serverCart.totals,
        isLoadingQuote,
        promotion,
        isPromotionLoading,
        promotionErrorKey: promotionFailureKey,
        checkoutPromotionCode: activePromotionCode(promotion),
        cartError,
        addToCart,
        updateCartItemQuantity,
        removeCartItem,
        clearCart,
        setCustomer,
        setOrderType,
        setTableNumber,
        setPickupTime,
        setPromotionCode,
        setSpecialInstructions,
        applyPromotion,
        removePromotion,
        invalidatePromotion,
        resetCart,
      }}
    >
      {children}
    </POSCartContext.Provider>
  );
};

export function usePOSCart(): POSCartContextType {
  const ctx = useContext(POSCartContext);
  if (!ctx) {
    throw new Error('usePOSCart must be used within a POSCartProvider');
  }
  return ctx;
}
