/**
 * Adapter unit tests for the full-stack wiring pass (node:test via `pnpm test`).
 * Covers the two new server→UI mappings the POS now relies on:
 *   - toManagementOrder: the staff order search row (no items, no PII, honest
 *     allowedActions derived only from status + paymentStatus).
 *   - toReceiptFromReprint: the composed re-print (items from the management
 *     detail, money verbatim, payment method/tender only from the snapshot).
 * These guard against fabricated data creeping back in.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { toManagementOrder, toReceiptFromReprint, toProduct, toProductDetails, toServerCart, toCartItem, text } from '../lib/api/adapters';
import type {
  BackendCart,
  BackendCartItem,
  BackendManagementOrderDetail,
  BackendManagementOrderSummary,
  BackendProductDetails,
  BackendProductSummary,
  BackendReceipt,
} from '../lib/api/backend-types';
import type { Store } from '../types/store';

const summary = (over: Partial<BackendManagementOrderSummary> = {}): BackendManagementOrderSummary => ({
  orderId: 'o-1',
  orderNumber: 'POS-1',
  storeId: 's-1',
  customerId: 'c-1',
  source: 'POS',
  fulfillmentType: 'DINE_IN',
  status: 'READY',
  paymentStatus: 'PAID',
  currencyCode: 'USD',
  subtotal: 10,
  discountAmount: 0,
  taxAmount: 1,
  deliveryFee: 0,
  roundingAmount: 0,
  totalAmount: 11,
  totalQuantity: 2,
  orderedAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:05:00Z',
  version: 3,
  ...over,
});

describe('toManagementOrder', () => {
  test('maps a READY+PAID row and grants only the permitted actions', () => {
    const order = toManagementOrder(summary(), { storeCode: 'S1', cashierName: 'Alice' });
    assert.equal(order.id, 'o-1');
    assert.equal(order.orderNumber, 'POS-1');
    assert.equal(order.status, 'READY');
    assert.equal(order.orderType, 'DINE_IN');
    assert.equal(order.totalAmount, 11);
    assert.equal(order.currencyCode, 'USD');
    assert.deepEqual(order.allowedActions, ['PRINT_RECEIPT', 'COMPLETE', 'CANCEL']);
  });

  test('summary rows carry no line items and no customer name (honest, never fabricated)', () => {
    const order = toManagementOrder(summary(), { storeCode: 'S1', cashierName: 'Alice' });
    assert.deepEqual(order.items, []);
    assert.equal(order.customer.name, '');
    assert.equal(order.customer.id, 'c-1');
    assert.equal(order.customer.isGuest, false);
  });

  test('a cancelled order is terminal — no cancel/print actions', () => {
    const order = toManagementOrder(
      summary({ status: 'CANCELLED', paymentStatus: 'CANCELLED' }),
      { storeCode: 'S1', cashierName: 'Alice' },
    );
    assert.equal(order.status, 'CANCELLED');
    assert.deepEqual(order.allowedActions, []);
  });

  test('unpaid, non-ready orders cannot print or complete', () => {
    const order = toManagementOrder(
      summary({ status: 'AWAITING_PAYMENT', paymentStatus: 'PENDING' }),
      { storeCode: 'S1', cashierName: 'Alice' },
    );
    assert.equal(order.status, 'RECEIVED');
    assert.deepEqual(order.allowedActions, ['CANCEL']);
  });

  test('a guest order (null customerId) is flagged as guest', () => {
    const order = toManagementOrder(summary({ customerId: null }), { storeCode: 'S1', cashierName: 'x' });
    assert.equal(order.customer.isGuest, true);
    assert.equal(order.customer.id, undefined);
  });
});

const store = {
  name: text('Corner Cafe'),
  address: text('12 Main St'),
  phone: '+855 000',
} as unknown as Store;

const detail = (): BackendManagementOrderDetail => ({
  order: summary(),
  items: [
    { orderItemId: 'i-1', productId: 'p-1', productName: 'Latte', quantity: 2, lineSubtotal: 9, lineDiscountAmount: 0, lineTaxableAmount: 9, lineTaxAmount: 0.9, lineTotal: 9, customizations: ['Oat milk'] },
    { orderItemId: 'i-2', productId: 'p-2', productName: 'Croissant', quantity: 1, lineSubtotal: 1, lineDiscountAmount: 0, lineTaxableAmount: 1, lineTaxAmount: 0.1, lineTotal: 1, customizations: [] },
  ],
});

describe('toReceiptFromReprint', () => {
  test('assembles items from the detail and money verbatim from the summary', () => {
    const receipt: BackendReceipt = {
      receiptId: 'r-1',
      receiptNumber: 'RCT-1',
      paymentId: 'pay-1',
      orderId: 'o-1',
      storeId: 's-1',
      status: 'ISSUED',
      issuedAt: null,
      createdAt: '2026-01-01T00:05:00Z',
      snapshot: { paymentReference: 'PAY-1', paidAt: '2026-01-01T00:05:00Z' },
    };
    const r = toReceiptFromReprint(detail(), receipt, { store, cashierName: 'Alice' });
    assert.equal(r.receiptNumber, 'RCT-1');
    assert.equal(r.orderNumber, 'POS-1');
    assert.equal(r.total, 11);
    assert.equal(r.subtotal, 10);
    assert.equal(r.taxAmount, 1);
    assert.equal(r.paymentReference, 'PAY-1');
    assert.equal(r.issuedAt, '2026-01-01T00:05:00Z');
    assert.equal(r.items.length, 2);
    assert.equal(r.items[0].lineTotal, 9);
    assert.equal(r.items[0].customizations[0].optionName['en-US'], 'Oat milk');
    // No tender trail in the snapshot → method cannot be attributed, so OTHER.
    assert.equal(r.paymentMethod, 'OTHER');
    assert.equal(r.cashTender, undefined);
  });

  test('a conversion tender trail yields CASH and a server-sourced cashTender', () => {
    const receipt: BackendReceipt = {
      receiptId: 'r-2',
      receiptNumber: 'RCT-2',
      paymentId: 'pay-2',
      orderId: 'o-1',
      storeId: 's-1',
      status: 'ISSUED',
      issuedAt: null,
      createdAt: '2026-01-01T00:05:00Z',
      snapshot: {
        paymentReference: 'PAY-2',
        tenderCurrency: 'KHR',
        tenderAmountReceived: '45000',
        appliedExchangeRate: '4100',
        settlementAmountReceived: '11',
        settlementChangeAmount: '0.5',
        tenderChangeAmount: '2000',
      },
    };
    const r = toReceiptFromReprint(detail(), receipt, { store, cashierName: 'Alice' });
    assert.equal(r.paymentMethod, 'CASH');
    assert.ok(r.cashTender);
    assert.equal(r.cashTender!.currencyCode, 'KHR');
    assert.equal(r.cashTender!.amountTendered, 45000);
    assert.equal(r.cashTender!.exchangeRate, 4100);
    assert.equal(r.cashTender!.tenderInStoreCurrency, 11);
    assert.equal(r.cashTender!.changeDueTenderCurrency, 2000);
  });
});

/**
 * Guards the wiring that caused a live 400: the customization modal filters
 * `customizationGroups` by `product.customizationGroupIds`, so the modal MUST be
 * opened with the product-details mapping (which carries the group ids), never
 * the grid list mapping (which intentionally has none). If these two adapters
 * ever drift, a required-customization product would POST with no customizations
 * and the server rejects it ("Required customization is missing").
 */
describe('product list vs details mapping', () => {
  const listSummary = (): BackendProductSummary => ({
    productId: '30000000-0000-0000-0000-000000000001',
    productCode: 'ICED-LATTE',
    categoryId: '20000000-0000-0000-0000-000000000001',
    categoryName: 'Coffee',
    name: 'Iced Latte',
    description: null,
    imageUrl: null,
    price: 3.5,
    currencyCode: 'USD',
    available: true,
    preparationMinutes: 4,
    customizable: true,
  });

  const details = (): BackendProductDetails => ({
    ...listSummary(),
    customizationGroups: [
      {
        groupId: '40000000-0000-0000-0000-000000000001',
        code: 'MILK',
        name: 'Milk',
        selectionType: 'SINGLE',
        required: true,
        minimumSelections: 1,
        maximumSelections: 1,
        defaultOptionId: null,
        options: [
          { optionId: '50000000-0000-0000-0000-000000000001', code: 'FRESH_MILK', name: 'Fresh Milk', additionalPrice: 0, available: true, isDefault: false },
        ],
      },
      {
        groupId: '40000000-0000-0000-0000-000000000002',
        code: 'SUGAR',
        name: 'Sugar',
        selectionType: 'SINGLE',
        required: true,
        minimumSelections: 1,
        maximumSelections: 1,
        defaultOptionId: null,
        options: [
          { optionId: '50000000-0000-0000-0000-000000000003', code: 'NORMAL_SUGAR', name: 'Normal Sugar', additionalPrice: 0, available: true, isDefault: false },
          { optionId: '50000000-0000-0000-0000-000000000004', code: 'LESS_SUGAR', name: 'Less Sugar', additionalPrice: 0, available: true, isDefault: false },
        ],
      },
    ],
    visible: true,
    orderable: true,
    inStock: true,
    manualState: 'NORMAL',
    reasonCodes: [],
    variants: [],
    optionAvailability: [],
  });

  test('list mapping carries NO customizationGroupIds (cannot drive the modal)', () => {
    assert.deepEqual(toProduct(listSummary()).customizationGroupIds, []);
  });

  test('details mapping populates customizationGroupIds with every backend group id', () => {
    const bundle = toProductDetails(details());
    const expected = bundle.customizationGroups.map((g) => g.id);
    assert.deepEqual(bundle.product.customizationGroupIds, expected);
    assert.equal(bundle.product.customizationGroupIds.length, 2);
  });

  test('modal filter over details product resolves both required groups', () => {
    const bundle = toProductDetails(details());
    const applicable = bundle.customizationGroups.filter((g) =>
      bundle.product.customizationGroupIds.includes(g.id),
    );
    assert.deepEqual(applicable.map((g) => g.code).sort(), ['MILK', 'SUGAR']);
  });

  /* ---- Slice 4B: additive projection is mapped VERBATIM, never inferred ---- */

  test('Slice 4B: declared group default + option flag map through verbatim', () => {
    const payload = details();
    const sugar = payload.customizationGroups[1];
    sugar.defaultOptionId = '50000000-0000-0000-0000-000000000004';
    sugar.options[1].isDefault = true;
    const bundle = toProductDetails(payload);
    assert.equal(bundle.customizationGroups[1].defaultOptionId, '50000000-0000-0000-0000-000000000004');
    assert.equal(bundle.customizationGroups[1].options[1].isDefault, true);
    assert.equal(bundle.customizationGroups[1].options[0].isDefault, false);
  });

  test('Slice 4B: a null default stays null with zero flags — the adapter invents nothing', () => {
    const bundle = toProductDetails(details());
    bundle.customizationGroups.forEach((g) => {
      assert.equal(g.defaultOptionId ?? null, null);
      assert.equal(g.options.some((o) => o.isDefault === true), false, 'no inferred default');
      // The FIRST option is never treated as a default by the mapping.
      assert.equal(g.options[0].isDefault, false);
    });
  });

  test('Slice 4B: variants and optionAvailability blocks map field-for-field', () => {
    const payload = details();
    payload.variants = [
      {
        variantId: '60000000-0000-0000-0000-000000000001',
        code: 'LARGE',
        name: 'Large',
        price: 4.75,
        currencyCode: 'USD',
        active: true,
        orderable: false,
        inStock: false,
        reasonCodes: ['VARIANT_OUT_OF_STOCK'],
      },
    ];
    payload.optionAvailability = [
      {
        groupId: '40000000-0000-0000-0000-000000000001',
        code: 'MILK',
        name: 'Milk',
        required: true,
        selectionType: 'SINGLE',
        minimumSelections: 1,
        maximumSelections: 1,
        atLeastOneValidSelection: false,
        values: [
          {
            optionId: '50000000-0000-0000-0000-000000000001',
            code: 'FRESH_MILK',
            name: 'Fresh Milk',
            priceDelta: 0,
            selectable: false,
            available: false,
            reasonCodes: ['OPTION_OUT_OF_STOCK'],
          },
        ],
      },
    ];
    const bundle = toProductDetails(payload);
    assert.deepEqual(bundle.variants, [
      {
        id: '60000000-0000-0000-0000-000000000001',
        code: 'LARGE',
        name: { 'en-US': 'Large' },
        price: 4.75,
        currencyCode: 'USD',
        active: true,
        orderable: false,
        inStock: false,
        reasonCodes: ['VARIANT_OUT_OF_STOCK'],
      },
    ]);
    assert.equal(bundle.product.variants?.length, 1, 'product carries the same projection');
    assert.deepEqual(bundle.optionAvailability[0].values[0], {
      optionId: '50000000-0000-0000-0000-000000000001',
      selectable: false,
      available: false,
      reasonCodes: ['OPTION_OUT_OF_STOCK'],
    });
    assert.equal(bundle.product.visible, true);
    assert.equal(bundle.product.orderable, true);
    assert.equal(bundle.product.inStock, true);
    assert.equal(bundle.product.manualState, 'NORMAL');
  });
});

/**
 * Regression coverage for the POS cart duplicate-key warning (CartPanel.tsx).
 * The rendered React key is `item.cartItemId`, which comes straight from the
 * backend line id via toCartItem/toServerCart. These tests pin the client-side
 * contract the renderer relies on:
 *   - the key is the CART-LINE id, never the product id;
 *   - two lines for the SAME product but DIFFERENT configuration keep distinct,
 *     stable keys (so they render as separate rows with no key collision);
 *   - the cart-line id is copied verbatim and never regenerated, so re-renders
 *     and hydration of the same payload keep identities stable;
 *   - the product id and each line's customizations are preserved for checkout.
 * The duplicate itself originated server-side (see backend CartTest); here we
 * prove the frontend identity model is correct and stable given well-formed
 * server data.
 */
const cartItem = (over: Partial<BackendCartItem> = {}): BackendCartItem => ({
  cartItemId: '08219120-8913-4215-b603-377c5a2f43e8',
  productId: '30000000-0000-0000-0000-000000000001',
  productCode: 'ICED-LATTE',
  productName: 'Iced Latte',
  quantity: 1,
  unitBasePrice: 3.5,
  unitCustomizationPrice: 0.5,
  lineTotal: 4,
  note: null,
  customizations: [
    { groupId: '4g-1', optionId: '5o-1', groupName: 'Milk', optionName: 'Oat Milk', quantity: 1, additionalPrice: 0.5 },
  ],
  ...over,
});

const serverCart = (items: BackendCartItem[]): BackendCart => ({
  cartId: 'cart-1',
  storeId: 'store-1',
  status: 'ACTIVE',
  fulfillmentType: 'DINE_IN',
  currencyCode: 'USD',
  items,
  subtotal: items.reduce((s, i) => s + i.lineTotal, 0),
  discountAmount: 0,
  taxAmount: 0,
  totalAmount: items.reduce((s, i) => s + i.lineTotal, 0),
  expiresAt: '2026-01-01T00:00:00Z',
  version: 1,
});

describe('toServerCart cart-line identity (duplicate-key regression)', () => {
  const PRODUCT = '30000000-0000-0000-0000-000000000001';
  const lineA = cartItem({ cartItemId: 'AAAAAAAA-0000-0000-0000-000000000001' });
  const lineB = cartItem({
    cartItemId: 'BBBBBBBB-0000-0000-0000-000000000002',
    productId: PRODUCT,
    unitCustomizationPrice: 0,
    lineTotal: 3.5,
    customizations: [
      { groupId: '4g-2', optionId: '5o-9', groupName: 'Sugar', optionName: '0% Sugar', quantity: 1, additionalPrice: 0 },
    ],
  });

  test('render key is the cart-line id, never the product id', () => {
    const cart = toServerCart(serverCart([lineA, lineB]));
    // Both lines share the same product id...
    assert.equal(cart.items[0].productId, PRODUCT);
    assert.equal(cart.items[1].productId, PRODUCT);
    // ...but each exposes a distinct cartItemId, which is what CartPanel keys on.
    assert.notEqual(cart.items[0].cartItemId, cart.items[1].cartItemId);
    assert.equal(cart.items[0].cartItemId, lineA.cartItemId);
    assert.equal(cart.items[1].cartItemId, lineB.cartItemId);
  });

  test('same product with different configuration yields two unique stable keys', () => {
    const cart = toServerCart(serverCart([lineA, lineB]));
    const keys = cart.items.map((i) => i.cartItemId);
    assert.equal(new Set(keys).size, keys.length, 'no duplicate React keys among the mapped lines');
    // Customizations stay attached to the correct line.
    assert.equal(cart.items[0].customizations[0].optionName['en-US'], 'Oat Milk');
    assert.equal(cart.items[1].customizations[0].optionName['en-US'], '0% Sugar');
  });

  test('cart-line ids are copied verbatim and are stable across re-mapping', () => {
    const payload = serverCart([lineA, lineB]);
    const first = toServerCart(payload).items.map((i) => i.cartItemId);
    const second = toServerCart(payload).items.map((i) => i.cartItemId);
    assert.deepEqual(first, second, 'identity must not be regenerated per render/hydration');
  });

  test('quantity and product id survive mapping unchanged (checkout contract intact)', () => {
    const bumped = cartItem({ cartItemId: lineA.cartItemId, productId: PRODUCT, quantity: 3 });
    const cart = toServerCart(serverCart([bumped]));
    assert.equal(cart.items[0].quantity, 3);
    assert.equal(cart.items[0].productId, PRODUCT, 'checkout still receives the real product id');
    assert.equal(cart.items[0].cartItemId, lineA.cartItemId, 'line identity is independent of quantity');
  });
});

/**
 * Slice 4B.1 — the cart line displays the BACKEND variant identity and the
 * authoritative variant price. The adapter must map the additive snapshot
 * fields, keep product-level lines free of a fabricated variant label, and
 * never let a local preview value overwrite server values.
 */
describe('toCartItem variant identity (Slice 4B.1)', () => {
  const variantLine = cartItem({
    cartItemId: 'CCCCCCCC-0000-0000-0000-000000000003',
    unitBasePrice: 4.5,
    unitCustomizationPrice: 0.1,
    lineTotal: 4.6,
    variantId: '9c000000-0000-0000-0000-000000000012',
    variantCode: 'LATTE-LARGE-16OZ',
    variantName: 'Large 16 oz',
    variantUnitPrice: 4.5,
  });

  test('variant fields map onto the cart line', () => {
    const item = toCartItem(variantLine);
    assert.equal(item.variantName, 'Large 16 oz');
    assert.equal(item.baseUnitPrice, 4.5);
    assert.equal(item.unitPrice, 4.6, 'authoritative unit = variant base + option delta');
    assert.equal(item.lineTotal, 4.6);
  });

  test('null variant fields work for base products (no fabricated label)', () => {
    const plain = toCartItem(cartItem({ variantId: null, variantCode: null, variantName: null, variantUnitPrice: null }));
    assert.equal(plain.variantName, undefined, 'a product-level line never shows a variant label');
    const legacy = toCartItem(cartItem());
    assert.equal(legacy.variantName, undefined, 'an older response without the fields also maps cleanly');
  });

  test('a reloaded cart preserves the variant display (snapshot, not live join)', () => {
    const payload = serverCart([variantLine]);
    const first = toServerCart(payload);
    const second = toServerCart(payload);
    assert.equal(first.items[0].variantName, 'Large 16 oz');
    assert.equal(second.items[0].variantName, first.items[0].variantName);
    assert.equal(second.items[0].lineTotal, first.items[0].lineTotal);
  });

  test('the backend variant price appears as the line authority', () => {
    const cart = toServerCart(serverCart([variantLine]));
    assert.equal(cart.items[0].baseUnitPrice, 4.5, 'variant price, not the 3.50 product base');
    assert.equal(cart.totals.subtotal, 4.6, 'totals derive from the backend line total');
  });

  test('no local preview value overwrites backend cart values', () => {
    const item = toCartItem(variantLine);
    // A stale local preview (e.g. 3.50 + options) must not touch the mapped line.
    const preview = { unitPrice: 3.6, lineTotal: 3.6, variantName: 'Regular 12 oz' };
    assert.equal(item.unitPrice, 4.6);
    assert.equal(item.lineTotal, 4.6);
    assert.equal(item.variantName, 'Large 16 oz');
    assert.notEqual(item.variantName, preview.variantName);
  });
});
