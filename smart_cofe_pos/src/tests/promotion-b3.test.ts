/**
 * Phase B3 — POS promotion behavior that is pure (no browser runner exists):
 * quote mapping, rejection translation, stale invalidation, single-flight apply,
 * checkout payload containment, and authoritative replacement from the checkout
 * Order response.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { en } from '../lib/i18n/dictionaries/en';
import { km } from '../lib/i18n/dictionaries/km';
import { vi } from '../lib/i18n/dictionaries/vi';
import { id } from '../lib/i18n/dictionaries/id';
import {
  PROMOTION_REASON_KEYS,
  PROMOTION_REASON_UNKNOWN,
  activePromotionCode,
  advisoryTotal,
  cartFingerprint,
  checkoutFields,
  checkoutPromotionErrorKey,
  createPromotionApplyGate,
  markQuoteStale,
  promotionReasonKey,
  promotionStatus,
  toPromotionView,
} from '../lib/cart/promotion';
import { toOrder, toReceipt } from '../lib/api/adapters';
import type { BackendOrder, BackendPayment } from '../lib/api/backend-types';
import type { Store } from '../types/store';

const dicts = { en, km, vi, id } as const;
type Lang = keyof typeof dicts;

const QUOTE_KEYS = [
  'cart.promotionTitle',
  'cart.promotionPlaceholder',
  'cart.promotionRemove',
  'cart.promotionAdvisory',
  'cart.promotionEligibleSubtotal',
  'cart.promotionDiscount',
  'cart.promotionEstimatedTotal',
  'cart.promotionEstimateNote',
  'cart.promotionStale',
  'cart.promotionReapply',
  'cart.promotionApplying',
  'cart.promotionEligibleAnnounce',
  'cart.promotionApplyHint',
  'promotion.error.revalidationRequired',
  'promotion.error.alreadyRedeemed',
  'promotion.error.reservationConflict',
  PROMOTION_REASON_UNKNOWN,
  ...Object.values(PROMOTION_REASON_KEYS),
];

describe('POS promotion quote mapping', () => {
  test('an eligible quote becomes a non-stale advisory view', () => {
    const view = toPromotionView(
      {
        code: 'WELCOME10',
        name: 'Welcome 10',
        eligible: true,
        reasonCode: null,
        eligibleSubtotal: 10,
        discountAmount: 1,
        currencyCode: 'USD',
      },
      'welcome10',
    );
    assert.deepEqual(view, {
      code: 'WELCOME10',
      name: 'Welcome 10',
      eligible: true,
      reasonCode: null,
      eligibleSubtotal: 10,
      discountAmount: 1,
      currencyCode: 'USD',
      stale: false,
    });
  });

  test('a rejected quote keeps its stable reason and zero discount', () => {
    const view = toPromotionView(
      {
        code: 'WELCOME10',
        name: 'Welcome 10',
        eligible: false,
        reasonCode: 'PROMOTION_MINIMUM_NOT_MET',
        eligibleSubtotal: 4,
        discountAmount: 0,
        currencyCode: 'USD',
      },
      'WELCOME10',
    );
    assert.equal(view.eligible, false);
    assert.equal(view.discountAmount, 0);
    assert.equal(view.reasonCode, 'PROMOTION_MINIMUM_NOT_MET');
  });

  test('every backend reason code maps to a defined, localized key', () => {
    for (const code of Object.keys(PROMOTION_REASON_KEYS)) {
      const key = promotionReasonKey(code);
      assert.notEqual(key, PROMOTION_REASON_UNKNOWN, `${code} must have its own key`);
      for (const lang of Object.keys(dicts) as Lang[]) {
        const text = dicts[lang][key];
        assert.ok(text && text.trim().length > 0, `${lang} is missing ${key}`);
      }
    }
  });

  test('an unknown or absent reason falls back to the generic key', () => {
    assert.equal(promotionReasonKey('PROMOTION_SOMETHING_NEW'), PROMOTION_REASON_UNKNOWN);
    assert.equal(promotionReasonKey(null), PROMOTION_REASON_UNKNOWN);
  });
});

describe('POS promotion cart lifecycle', () => {
  test('a cart mutation marks a fresh quote stale exactly once', () => {
    const fresh = toPromotionView(
      {
        code: 'WELCOME10',
        name: 'Welcome 10',
        eligible: true,
        reasonCode: null,
        eligibleSubtotal: 10,
        discountAmount: 1,
        currencyCode: 'USD',
      },
      'WELCOME10',
    );
    const stale = markQuoteStale(fresh);
    assert.ok(stale);
    assert.equal(stale.stale, true);
    assert.equal(stale.eligibleSubtotal, 10, 'only the flag changes');
    assert.equal(markQuoteStale(stale), stale, 'idempotent');
    assert.equal(markQuoteStale(null), null);
  });

  test('a duplicate Apply cannot start while a quote is in flight', () => {
    const gate = createPromotionApplyGate();
    assert.equal(gate.tryStart(), true);
    assert.equal(gate.isApplying(), true);
    assert.equal(gate.tryStart(), false, 'second click is rejected');
    gate.finish();
    assert.equal(gate.isApplying(), false);
    assert.equal(gate.tryStart(), true, 'a later apply is allowed');
    gate.finish();
  });

  test('the advisory total never goes negative', () => {
    assert.equal(advisoryTotal(9.9, 1), 8.9);
    assert.equal(advisoryTotal(1, 5), 0);
  });
});

describe('POS promotion status and active code', () => {
  const eligibleQuote = toPromotionView(
    {
      code: 'WELCOME10',
      name: 'Welcome 10',
      eligible: true,
      reasonCode: null,
      eligibleSubtotal: 10,
      discountAmount: 1,
      currencyCode: 'USD',
    },
    'WELCOME10',
  );
  const rejectedQuote = toPromotionView(
    {
      code: 'WELCOME10',
      name: null,
      eligible: false,
      reasonCode: 'PROMOTION_EXPIRED',
      eligibleSubtotal: 0,
      discountAmount: 0,
      currencyCode: 'USD',
    },
    'WELCOME10',
  );

  test('promotionStatus covers idle, quoting, eligible, stale, rejected and error', () => {
    assert.equal(promotionStatus({ quote: null, loading: false, error: false }), 'idle');
    assert.equal(promotionStatus({ quote: null, loading: true, error: false }), 'quoting');
    assert.equal(promotionStatus({ quote: eligibleQuote, loading: false, error: false }), 'eligible');
    assert.equal(
      promotionStatus({ quote: markQuoteStale(eligibleQuote), loading: false, error: false }),
      'stale',
    );
    assert.equal(promotionStatus({ quote: rejectedQuote, loading: false, error: false }), 'rejected');
    assert.equal(promotionStatus({ quote: null, loading: false, error: true }), 'error');
    // A transport failure outranks a leftover quote so the cashier sees the failure.
    assert.equal(promotionStatus({ quote: eligibleQuote, loading: false, error: true }), 'error');
  });

  test('only an eligible, non-stale, non-blank quote yields a checkout code', () => {
    assert.equal(activePromotionCode(null), null);
    assert.equal(activePromotionCode(eligibleQuote), 'WELCOME10');
    assert.equal(activePromotionCode(markQuoteStale(eligibleQuote)), null, 'stale is never sent');
    assert.equal(activePromotionCode(rejectedQuote), null, 'rejected is never sent');
    assert.equal(activePromotionCode({ ...eligibleQuote, code: '   ' }), null, 'blank is never sent');
  });

  test('a stale quote cannot leak into the checkout body', () => {
    const stale = markQuoteStale(eligibleQuote);
    const body = checkoutFields({
      cartId: 'cart-1',
      fulfillmentType: 'DINE_IN',
      promotionCode: activePromotionCode(stale),
    });
    assert.equal(body.promotionCode, null);
    const freshBody = checkoutFields({
      cartId: 'cart-1',
      fulfillmentType: 'DINE_IN',
      promotionCode: activePromotionCode(eligibleQuote),
    });
    assert.equal(freshBody.promotionCode, 'WELCOME10');
  });

  test('removing the selection clears every checkout signal', () => {
    // Mirrors removePromotion: quote + fingerprint reset means no active code.
    assert.equal(activePromotionCode(null), null);
    assert.equal(promotionStatus({ quote: null, loading: false, error: false }), 'idle');
  });
});

describe('POS cart fingerprint', () => {
  const base = {
    cartId: 'cart-1',
    items: [
      { cartItemId: 'i1', productId: 'p1', quantity: 2, optionIds: ['sugar-50', 'milk-oat'] },
      { cartItemId: 'i2', productId: 'p2', quantity: 1, optionIds: [] },
    ],
  };

  test('is deterministic and insensitive to item and option ordering', () => {
    const reordered = {
      cartId: 'cart-1',
      items: [
        { cartItemId: 'i2', productId: 'p2', quantity: 1, optionIds: [] as string[] },
        { cartItemId: 'i1', productId: 'p1', quantity: 2, optionIds: ['milk-oat', 'sugar-50'] },
      ],
    };
    assert.equal(cartFingerprint(base), cartFingerprint(reordered));
    assert.equal(cartFingerprint(base), cartFingerprint(base), 'stable across calls');
  });

  test('changes when the cart identity changes', () => {
    const original = cartFingerprint(base);
    const quantity = cartFingerprint({
      ...base,
      items: [{ ...base.items[0], quantity: 3 }, base.items[1]],
    });
    const removed = cartFingerprint({ ...base, items: [base.items[0]] });
    const reconfigured = cartFingerprint({
      ...base,
      items: [{ ...base.items[0], optionIds: ['sugar-100', 'milk-oat'] }, base.items[1]],
    });
    const otherCart = cartFingerprint({ ...base, cartId: 'cart-2' });
    for (const variant of [quantity, removed, reconfigured, otherCart]) {
      assert.notEqual(variant, original);
    }
  });

  test('omitted options and empty options produce the same identity', () => {
    const noOptions = { cartId: 'cart-1', items: [{ cartItemId: 'i1', productId: 'p1', quantity: 1 }] };
    const emptyOptions = {
      cartId: 'cart-1',
      items: [{ cartItemId: 'i1', productId: 'p1', quantity: 1, optionIds: [] }],
    };
    assert.equal(cartFingerprint(noOptions), cartFingerprint(emptyOptions));
  });
});

describe('POS checkout payload', () => {
  test('sends the promotion code only — never any client-side money', () => {
    const body = checkoutFields({
      cartId: 'cart-1',
      fulfillmentType: 'DINE_IN',
      specialInstructions: 'no sugar',
      promotionCode: 'WELCOME10',
    });
    assert.deepEqual(body, {
      cartId: 'cart-1',
      fulfillmentType: 'DINE_IN',
      specialInstructions: 'no sugar',
      promotionCode: 'WELCOME10',
    });
    for (const forbidden of ['subtotal', 'discount', 'discountAmount', 'tax', 'taxAmount', 'total', 'totalAmount']) {
      assert.equal(forbidden in body, false, `${forbidden} must never be sent`);
    }
  });

  test('an absent code is sent as null, not omitted or fabricated', () => {
    const body = checkoutFields({ cartId: 'cart-1', fulfillmentType: 'PICKUP' });
    assert.equal(body.promotionCode, null);
    assert.equal(body.specialInstructions, null);
  });

  test('checkout promotion rejections map to keys; other errors pass through', () => {
    assert.equal(
      checkoutPromotionErrorKey({ code: 'PROMOTION_REQUIRES_REVALIDATION' }),
      'promotion.error.revalidationRequired',
    );
    assert.equal(checkoutPromotionErrorKey({ code: 'PROMOTION_MINIMUM_NOT_MET' }), 'promotion.reason.minimumNotMet');
    assert.equal(checkoutPromotionErrorKey({ code: 'CART_NOT_ACTIVE' }), null);
    assert.equal(checkoutPromotionErrorKey(new Error('network down')), null);
  });
});

describe('POS promotion locales', () => {
  test('en, km, vi and id define every promotion key with key parity', () => {
    const englishKeys = new Set(Object.keys(en));
    for (const key of QUOTE_KEYS) {
      assert.ok(englishKeys.has(key), `en is missing ${key}`);
      for (const lang of Object.keys(dicts) as Lang[]) {
        const text = dicts[lang][key];
        assert.ok(text && text.trim().length > 0, `${lang} is missing ${key}`);
      }
    }
  });

  test('Khmer renders the promotion UI in Khmer script, not latin fallback', () => {
    for (const key of QUOTE_KEYS) {
      assert.match(km[key], /[\u1780-\u17FF]/, `km ${key} must be Khmer script`);
    }
  });

  test('Vietnamese and Indonesian differ from English for the visible labels', () => {
    for (const key of ['cart.promotionTitle', 'cart.promotionStale', 'promotion.reason.expired']) {
      assert.notEqual(vi[key], en[key], `vi ${key} must be translated`);
      assert.notEqual(id[key], en[key], `id ${key} must be translated`);
    }
  });

  test('the card-unavailable copy is translated in every locale', () => {
    for (const key of ['payment.cardUnavailable', 'payment.cardGapBody', 'payment.error.cardGap']) {
      for (const lang of Object.keys(dicts) as Lang[]) {
        const text = dicts[lang][key];
        assert.ok(text && text.trim().length > 0, `${lang} is missing ${key}`);
      }
    }
  });

  test('no promotion or payment surface exposes internal engineering wording', () => {
    const cardKeys = ['payment.cardUnavailable', 'payment.cardGapBody', 'payment.error.cardGap'];
    for (const lang of Object.keys(dicts) as Lang[]) {
      for (const key of [...QUOTE_KEYS, ...cardKeys]) {
        const text = dicts[lang][key];
        assert.equal(text.includes('BACKEND API GAP'), false, `${lang} ${key} leaks internal wording`);
        assert.equal(text.includes('BackendGapError'), false, `${lang} ${key} leaks a class name`);
      }
    }
  });
});

describe('authoritative checkout response replaces the advisory quote', () => {
  const store: Store = {
    id: 'store-1',
    code: 'S1',
    name: { 'en-US': 'Branch' },
    address: { 'en-US': 'Addr' },
    phone: '000',
    currencyCode: 'USD',
    timezone: 'Asia/Phnom_Penh',
    isOpen: true,
    taxRatePercent: 10,
  };
  const order: BackendOrder = {
    orderId: 'order-1',
    orderNumber: 'ORD-1',
    status: 'CONFIRMED',
    paymentStatus: 'UNPAID',
    currencyCode: 'USD',
    subtotal: 10,
    discountAmount: 1,
    taxAmount: 0.9,
    deliveryFee: 0,
    roundingAmount: 0,
    totalAmount: 9.9,
    totalQuantity: 1,
    orderedAt: '2026-11-16T10:00:00Z',
    items: [
      {
        orderItemId: 'item-1',
        productId: 'product-1',
        productName: 'Latte',
        quantity: 1,
        lineSubtotal: 10,
        lineDiscountAmount: 1,
        lineTaxableAmount: 9,
        lineTaxAmount: 0.9,
        lineTotal: 9.9,
        customizations: [],
      },
    ],
    idempotentReplay: false,
    promotionId: 'promo-1',
    promotionCode: 'WELCOME10',
    promotionName: 'Welcome 10',
    promotionType: 'PERCENTAGE',
    promotionValue: 10,
    promotionEligibleSubtotal: 10,
    promotionDiscountAmount: 1,
    promotionVersion: 1,
  };
  const payment: BackendPayment = {
    paymentId: 'pay-1',
    paymentReference: 'PAY-1',
    orderId: 'order-1',
    method: 'CASH',
    status: 'PAID',
    currencyCode: 'USD',
    amount: 9.9,
    amountReceived: 20,
    changeAmount: 10.1,
    providerReference: null,
    qrPayload: null,
    expiresAt: null,
    paidAt: '2026-11-16T10:01:00Z',
    failureCode: null,
    idempotentReplay: false,
    conversion: null,
  };
  const ctx = { store, cashierName: 'Cashier', orderType: 'DINE_IN' as const, tableNumber: 'T-1' };

  test('the order uses the server totals and persisted promotion code', () => {
    const ui = toOrder(order, ctx);
    assert.equal(ui.subtotal, 10);
    assert.equal(ui.discountAmount, 1);
    assert.equal(ui.taxAmount, 0.9);
    assert.equal(ui.totalAmount, 9.9);
    assert.equal(ui.appliedPromotionCode, 'WELCOME10');
  });

  test('the receipt prints the persisted snapshot, not a client discount', () => {
    const receipt = toReceipt(order, payment, ctx);
    assert.equal(receipt.discount, 1);
    assert.equal(receipt.promotionCode, 'WELCOME10');
    assert.equal(receipt.taxAmount, 0.9);
    assert.equal(receipt.total, 9.9);
  });
});
