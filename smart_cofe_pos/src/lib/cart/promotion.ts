/**
 * Pure promotion mapping for the POS (Phase B3). Backend reason/error codes are
 * part of the API contract; the browser translates them to locale keys and never
 * renders SQL, class names or raw server messages.
 */

import type { PromotionQuoteView } from '../../types/cart';

export const PROMOTION_REASON_KEYS: Readonly<Record<string, string>> = {
  PROMOTION_NOT_FOUND: 'promotion.reason.notFound',
  PROMOTION_NOT_ACTIVE: 'promotion.reason.notActive',
  PROMOTION_NOT_STARTED: 'promotion.reason.notStarted',
  PROMOTION_EXPIRED: 'promotion.reason.expired',
  PROMOTION_STORE_NOT_ELIGIBLE: 'promotion.reason.storeNotEligible',
  PROMOTION_CURRENCY_MISMATCH: 'promotion.reason.currencyMismatch',
  PROMOTION_CUSTOMER_NOT_ELIGIBLE: 'promotion.reason.customerNotEligible',
  PROMOTION_NO_ELIGIBLE_ITEMS: 'promotion.reason.noEligibleItems',
  PROMOTION_MINIMUM_NOT_MET: 'promotion.reason.minimumNotMet',
  PROMOTION_USAGE_LIMIT_REACHED: 'promotion.reason.usageLimitReached',
  PROMOTION_CUSTOMER_LIMIT_REACHED: 'promotion.reason.customerLimitReached',
  PROMOTION_INVALID_CONFIGURATION: 'promotion.reason.invalidConfiguration',
};

export const PROMOTION_REASON_UNKNOWN = 'promotion.reason.unknown';

const CHECKOUT_ERROR_KEYS: Readonly<Record<string, string>> = {
  PROMOTION_REQUIRES_REVALIDATION: 'promotion.error.revalidationRequired',
  PROMOTION_ALREADY_REDEEMED: 'promotion.error.alreadyRedeemed',
  PROMOTION_RESERVATION_CONFLICT: 'promotion.error.reservationConflict',
};

export function isPromotionCode(code: unknown): code is string {
  return typeof code === 'string' && code.startsWith('PROMOTION_');
}

/** Quote rejection reason (HTTP 200, eligible=false) -> locale key. */
export function promotionReasonKey(code: string | null | undefined): string {
  if (!code) return PROMOTION_REASON_UNKNOWN;
  return PROMOTION_REASON_KEYS[code] ?? PROMOTION_REASON_UNKNOWN;
}

/**
 * Checkout-time promotion rejection (409) -> locale key. Returns null for any
 * non-promotion error so the caller keeps its own handling.
 */
export function checkoutPromotionErrorKey(err: unknown): string | null {
  if (typeof err !== 'object' || err === null) return null;
  const code = (err as { code?: unknown }).code;
  if (!isPromotionCode(code)) return null;
  return CHECKOUT_ERROR_KEYS[code] ?? promotionReasonKey(code);
}

/** Advisory total for display only (never sent to the server). */
export function advisoryTotal(cartTotal: number, discount: number): number {
  const cents = Math.round(cartTotal * 100) - Math.round(discount * 100);
  return Math.max(0, cents) / 100;
}

export interface BackendQuoteLike {
  code: string | null;
  name: string | null;
  eligible: boolean;
  reasonCode: string | null;
  eligibleSubtotal: number;
  discountAmount: number;
  currencyCode: string;
}

/** Server quote -> view model. Always starts fresh (never stale). */
export function toPromotionView(q: BackendQuoteLike, typedCode: string): PromotionQuoteView {
  return {
    code: q.code ?? typedCode,
    name: q.name,
    eligible: q.eligible,
    reasonCode: q.reasonCode,
    eligibleSubtotal: q.eligibleSubtotal,
    discountAmount: q.discountAmount,
    currencyCode: q.currencyCode,
    stale: false,
  };
}

/** A cart mutation makes the quoted snapshot advisory again. */
export function markQuoteStale(quote: PromotionQuoteView | null): PromotionQuoteView | null {
  return quote && !quote.stale ? { ...quote, stale: true } : quote;
}

export type PromotionStatus = 'idle' | 'quoting' | 'eligible' | 'rejected' | 'stale' | 'error';

/** Derived UI status only — eligibility itself is always the server's verdict. */
export function promotionStatus(input: {
  quote: PromotionQuoteView | null;
  loading: boolean;
  error: boolean;
}): PromotionStatus {
  if (input.loading) return 'quoting';
  if (input.error) return 'error';
  if (!input.quote) return 'idle';
  if (input.quote.eligible) return input.quote.stale ? 'stale' : 'eligible';
  return 'rejected';
}

/** Code that may be sent at checkout: eligible, fresh and non-blank. */
export function activePromotionCode(quote: PromotionQuoteView | null): string | null {
  return quote && quote.eligible && !quote.stale && quote.code.trim() ? quote.code : null;
}

export interface FingerprintLine {
  cartItemId: string;
  productId: string;
  quantity: number;
  optionIds?: readonly string[];
}

/**
 * Deterministic cart identity from identifiers only (no money). Two cart
 * responses with the same lines/quantities/configurations share a fingerprint,
 * so an unchanged reload never invalidates a valid quote.
 */
export function cartFingerprint(cart: { cartId: string; items: readonly FingerprintLine[] }): string {
  const lines = cart.items
    .map(
      (i) =>
        `${i.cartItemId}:${i.productId}:${i.quantity}:${[...(i.optionIds ?? [])].sort().join(',')}`,
    )
    .sort();
  return `${cart.cartId}|${lines.join(';')}`;
}

/**
 * Single-flight guard: a double click must never issue two quote requests.
 */
export function createPromotionApplyGate() {
  let applying = false;
  return {
    isApplying: () => applying,
    tryStart: () => {
      if (applying) return false;
      applying = true;
      return true;
    },
    finish: () => {
      applying = false;
    },
  };
}

/**
 * Exact checkout body fields. Only the code travels — never any client-side
 * money. Nullable fields are sent explicitly so the contract is one shape.
 */
export function checkoutFields(input: {
  cartId: string;
  fulfillmentType: string;
  specialInstructions?: string;
  promotionCode?: string | null;
}) {
  return {
    cartId: input.cartId,
    fulfillmentType: input.fulfillmentType,
    specialInstructions: input.specialInstructions ?? null,
    promotionCode: input.promotionCode ?? null,
  };
}
