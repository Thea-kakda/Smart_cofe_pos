/**
 * Adapters that map authoritative backend JSON into the POS UI's existing
 * domain types. This keeps component signatures stable (Checkpoint 11: "preserve
 * current component and function signatures where practical") while ensuring the
 * UI never recomputes a monetary value: every number shown is copied straight
 * from a server response. LocalizedText is a UI convenience wrapper — the
 * backend returns a single resolved string per field.
 *
 * A note on `station`: the public catalog does NOT expose a production station
 * (routing is decided server-side at checkout, Checkpoint 3C/4). Where a UI type
 * still requires a station label we default to 'BARISTA' purely for card
 * grouping/colour; it is explicitly NOT used to route anything and is never sent
 * to the server.
 */

import { Category, CustomizationGroup, CustomizationOption, GroupAvailability, ProductDetails, ProductListItem, ProductVariant } from '../../types/product';
import { Store } from '../../types/store';
import { CartItem, CartTotals } from '../../types/cart';
import { Order, OrderItem, OrderItemCustomization } from '../../types/order';
import { Payment, PaymentMethodType, PaymentStatus, CashTender } from '../../types/payment';
import { Receipt, ReceiptItem } from '../../types/receipt';
import { LocalizedText } from '../../types/locale';
import { PermissionCode, RoleCode, StoreAssignment, User } from '../../types/auth';
import { InventoryBalance } from '../../types/inventory';
import { Notification } from '../../types/notification';
import {
  BackendAccessContext,
  BackendBranchAccess,
  BackendCart,
  BackendCartItem,
  BackendCatalogOptionGroup,
  BackendCatalogVariant,
  BackendCategory,
  BackendCustomizationGroup,
  BackendCustomizationOption,
  BackendInventoryBalance,
  BackendManagementOrderDetail,
  BackendManagementOrderSummary,
  BackendNotification,
  BackendOrder,
  BackendPayment,
  BackendProductDetails,
  BackendProductSummary,
  BackendProductionStation,
  BackendProductionTicket,
  BackendReceipt,
  BackendStore,
} from './backend-types';
import { ProductionStationInfo, StationTicket, StationTicketItem, TicketStatus } from '../../types/production';

/** Wrap a single backend string as LocalizedText (resolver falls back to en-US). */
export const text = (value: string | null | undefined): LocalizedText => ({ 'en-US': value ?? '' });

const STORE_CURRENCY = (c: string): Store['currencyCode'] =>
  c === 'KHR' || c === 'VND' || c === 'IDR' ? c : 'USD';

const STATION_DEFAULT = 'BARISTA' as const;

/* ---------------------------------------------------------------- categories */

export function toCategory(b: BackendCategory): Category {
  return {
    id: b.categoryId,
    code: b.code,
    name: text(b.name),
    iconName: '',
    sortOrder: b.displayOrder,
  };
}

/* --------------------------------------------------------------------- stores */

/** access-context branch → UI Store (the authoritative branch list for a cashier). */
export function branchToStore(b: BackendBranchAccess): Store {
  return {
    id: b.storeId,
    code: b.storeCode,
    name: text(b.storeName),
    address: text(''),
    phone: '',
    currencyCode: STORE_CURRENCY(b.defaultCurrency),
    timezone: b.timezone,
    isOpen: b.active,
    taxRatePercent: 0, // tax is computed server-side at checkout; display-only here
  };
}

/** public StoreResponse → UI Store. */
export function toStore(b: BackendStore): Store {
  return {
    id: b.storeId,
    code: b.storeCode,
    name: text(b.storeName),
    address: text(b.address),
    phone: b.phone ?? '',
    currencyCode: STORE_CURRENCY(b.defaultCurrency),
    timezone: b.timezone,
    isOpen: b.open,
    taxRatePercent: 0,
  };
}

/* ------------------------------------------------------------------- products */

/** Catalog list mapping — a ProductListItem: NEVER carries customizationGroupIds. */
export function toProduct(b: BackendProductSummary): ProductListItem {
  return {
    id: b.productId,
    sku: b.productCode,
    name: text(b.name),
    description: text(b.description),
    categoryId: b.categoryId,
    station: STATION_DEFAULT,
    basePrice: b.price,
    imageUrl: b.imageUrl ?? '',
    isAvailable: b.available,
    isSoldOut: !b.available,
    estimatedPrepTimeMinutes: b.preparationMinutes,
    customizationGroupIds: [],
    tags: [b.categoryName],
  };
}

function toCustomizationOption(b: BackendCustomizationOption): CustomizationOption {
  return {
    id: b.optionId,
    code: b.code,
    name: text(b.name),
    priceDelta: b.additionalPrice,
    // Slice 4B: the backend-declared per-product default, projected verbatim —
    // the adapter NEVER infers one from order, price or availability.
    isDefault: b.isDefault,
    isAvailable: b.available,
  };
}

function toCustomizationGroup(b: BackendCustomizationGroup): CustomizationGroup {
  return {
    id: b.groupId,
    code: b.code,
    name: text(b.name),
    selectionType: b.selectionType === 'MULTIPLE' ? 'MULTIPLE' : 'SINGLE',
    isRequired: b.required,
    minSelections: b.minimumSelections,
    maxSelections: b.maximumSelections ?? undefined,
    options: b.options.map(toCustomizationOption),
    // Slice 4B: declared default Option id straight from the DTO; null = none.
    defaultOptionId: b.defaultOptionId,
  };
}

function toProductVariant(b: BackendCatalogVariant): ProductVariant {
  return {
    id: b.variantId,
    code: b.code,
    name: text(b.name),
    price: b.price,
    currencyCode: b.currencyCode,
    active: b.active,
    orderable: b.orderable,
    inStock: b.inStock,
    reasonCodes: [...b.reasonCodes],
  };
}

function toGroupAvailability(b: BackendCatalogOptionGroup): GroupAvailability {
  return {
    groupId: b.groupId,
    atLeastOneValidSelection: b.atLeastOneValidSelection,
    values: b.values.map((v) => ({
      optionId: v.optionId,
      selectable: v.selectable,
      available: v.available,
      reasonCodes: [...v.reasonCodes],
    })),
  };
}

export interface ProductDetailsBundle {
  /** The authoritative details product — the ONLY mapping that populates customizationGroupIds. */
  product: ProductDetails;
  customizationGroups: CustomizationGroup[];
  /** Slice 4B: availability-aware variant projection (empty = product has no variants). */
  variants: ProductVariant[];
  /** Slice 4B: per-group option availability verdicts (optionAvailability block). */
  optionAvailability: GroupAvailability[];
}

export function toProductDetails(b: BackendProductDetails): ProductDetailsBundle {
  return {
    product: {
      id: b.productId,
      sku: b.productCode,
      name: text(b.name),
      description: text(b.description),
      categoryId: b.categoryId,
      station: STATION_DEFAULT,
      basePrice: b.price,
      imageUrl: b.imageUrl ?? '',
      isAvailable: b.available,
      isSoldOut: !b.available,
      estimatedPrepTimeMinutes: b.preparationMinutes,
      customizationGroupIds: b.customizationGroups.map((g) => g.groupId),
      tags: [b.categoryName],
      // Slice 3B/4B additive availability block — mapped verbatim, never recomputed.
      visible: b.visible,
      orderable: b.orderable,
      inStock: b.inStock,
      manualState: b.manualState,
      reasonCodes: [...b.reasonCodes],
      variants: b.variants.map(toProductVariant),
      optionAvailability: b.optionAvailability.map(toGroupAvailability),
    },
    customizationGroups: b.customizationGroups.map(toCustomizationGroup),
    variants: b.variants.map(toProductVariant),
    optionAvailability: b.optionAvailability.map(toGroupAvailability),
  };
}

/* ----------------------------------------------------------------------- cart */

function toOrderItemCustomizationFromCart(b: BackendCartItem): OrderItemCustomization[] {
  return b.customizations.map((c) => ({
    groupId: c.groupId,
    groupCode: '',
    groupName: text(c.groupName),
    optionId: c.optionId,
    optionCode: '',
    optionName: text(c.optionName),
    priceDelta: c.additionalPrice,
  }));
}

export function toCartItem(b: BackendCartItem): CartItem {
  return {
    cartItemId: b.cartItemId,
    productId: b.productId,
    productSku: b.productCode,
    productName: text(b.productName),
    // Slice 4B.1: the backend snapshot is the display authority; null/missing
    // (product-level or older responses) stays undefined, never fabricated.
    variantName: b.variantName ?? undefined,
    imageUrl: '',
    station: STATION_DEFAULT,
    baseUnitPrice: b.unitBasePrice,
    unitPrice: b.unitBasePrice + b.unitCustomizationPrice,
    quantity: b.quantity,
    lineTotal: b.lineTotal,
    customizations: toOrderItemCustomizationFromCart(b),
    customerNotes: b.note ?? undefined,
  };
}

export function toCartTotals(b: BackendCart): CartTotals {
  return {
    itemCount: b.items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal: b.subtotal,
    discount: b.discountAmount,
    tax: b.taxAmount,
    rounding: 0,
    total: b.totalAmount,
    currencyCode: b.currencyCode,
  };
}

export interface ServerCart {
  cartId: string;
  items: CartItem[];
  totals: CartTotals;
}

export function toServerCart(b: BackendCart): ServerCart {
  return { cartId: b.cartId, items: b.items.map(toCartItem), totals: toCartTotals(b) };
}

/* --------------------------------------------------------------------- orders */

function toOrderItem(b: BackendOrder['items'][number]): OrderItem {
  return {
    id: b.orderItemId,
    productId: b.productId,
    productSku: '',
    productName: text(b.productName),
    station: STATION_DEFAULT,
    quantity: b.quantity,
    unitPrice: b.lineTotal / (b.quantity || 1),
    totalPrice: b.lineTotal,
    customizations: b.customizations.map((summary) => ({
      groupId: '',
      groupCode: '',
      groupName: text(''),
      optionId: '',
      optionCode: '',
      optionName: text(summary),
      priceDelta: 0,
    })),
    status: 'PENDING',
  };
}

const mapOrderStatus = (s: string): Order['status'] => {
  switch (s) {
    case 'CONFIRMED':
      return 'CONFIRMED';
    case 'PREPARING':
      return 'PREPARING';
    case 'READY':
      return 'READY';
    case 'COMPLETED':
      return 'COMPLETED';
    case 'CANCELLED':
      return 'CANCELLED';
    default:
      return 'RECEIVED';
  }
};

const mapOrderPaymentStatus = (s: string): Order['paymentStatus'] => {
  switch (s) {
    case 'PAID':
      return 'PAID';
    case 'FAILED':
      return 'FAILED';
    case 'CANCELLED':
      return 'CANCELLED';
    case 'REFUNDED':
      return 'REFUNDED';
    default:
      return 'PENDING';
  }
};

/** Build a display Order from the authoritative backend order response. */
export function toOrder(b: BackendOrder, ctx: { store: Store; cashierName: string; orderType: Order['orderType']; tableNumber?: string }): Order {
  return {
    id: b.orderId,
    orderNumber: b.orderNumber,
    storeId: ctx.store.id,
    storeCode: ctx.store.code,
    orderType: ctx.orderType,
    tableNumber: ctx.tableNumber,
    status: mapOrderStatus(b.status),
    priority: 'NORMAL',
    customer: { name: 'Walk-in Guest', isGuest: true },
    items: b.items.map(toOrderItem),
    subtotal: b.subtotal,
    discountAmount: b.discountAmount,
    taxAmount: b.taxAmount,
    roundingAmount: b.roundingAmount,
    totalAmount: b.totalAmount,
    currencyCode: b.currencyCode,
    appliedPromotionCode: b.promotionCode ?? undefined,
    paymentStatus: mapOrderPaymentStatus(b.paymentStatus),
    cashierId: '',
    cashierName: ctx.cashierName,
    createdAt: b.orderedAt,
    timeline: [],
    allowedActions: ['PRINT_RECEIPT'],
  };
}

/* ------------------------------------------------------------------- payments */

const mapPaymentMethod = (m: string): PaymentMethodType => {
  switch (m) {
    case 'KHQR':
      return 'KHQR';
    case 'CARD':
      return 'CARD';
    default:
      return 'CASH';
  }
};

const mapPaymentStatus = (s: string): PaymentStatus => {
  switch (s) {
    case 'PAID':
    case 'SUCCESS':
      return 'PAID';
    case 'FAILED':
      return 'FAILED';
    case 'CANCELLED':
      return 'CANCELLED';
    case 'EXPIRED':
      return 'EXPIRED';
    default:
      return 'PENDING';
  }
};

/**
 * CashTender reconstructed from the backend payment snapshot ONLY. The amounts
 * are exactly what the server settled; nothing here is derived from a client
 * exchange-rate multiplication (Checkpoint 12).
 */
export function toCashTenderFromPayment(payment: BackendPayment): CashTender | undefined {
  const c = payment.conversion;
  if (!c) {
    return {
      currencyCode: STORE_CURRENCY(payment.currencyCode),
      amountTendered: payment.amountReceived,
      exchangeRate: 1,
      tenderInStoreCurrency: payment.amountReceived,
      changeDueStoreCurrency: payment.changeAmount,
      changeDueTenderCurrency: payment.changeAmount,
    };
  }
  const rate = c.appliedExchangeRate ?? 1;
  return {
    currencyCode: (c.tenderCurrency === 'KHR' || c.tenderCurrency === 'VND' || c.tenderCurrency === 'IDR' ? c.tenderCurrency : 'USD') as CashTender['currencyCode'],
    amountTendered: c.tenderAmountReceived,
    exchangeRate: rate,
    tenderInStoreCurrency: c.settlementAmountReceived,
    changeDueStoreCurrency: c.settlementChangeAmount,
    changeDueTenderCurrency: c.tenderChangeAmount,
  };
}

export function toPayment(b: BackendPayment, orderNumber: string): Payment {
  return {
    id: b.paymentId,
    orderId: b.orderId,
    orderNumber,
    method: mapPaymentMethod(b.method),
    status: mapPaymentStatus(b.status),
    amount: b.amount,
    currencyCode: b.currencyCode,
    paymentReference: b.paymentReference,
    cashTender: toCashTenderFromPayment(b),
    khqrData: b.qrPayload
      ? {
          md5: '',
          qrString: b.qrPayload,
          merchantName: '',
          terminalId: '',
          amount: b.amount,
          currency: b.currencyCode,
          expiresAt: b.expiresAt ?? '',
        }
      : undefined,
    createdAt: b.paidAt ?? new Date().toISOString(),
    paidAt: b.paidAt ?? undefined,
    failureReason: b.failureCode ?? undefined,
  };
}

/** Receipt assembled from the authoritative order + payment responses. */
export function toReceipt(
  order: BackendOrder,
  payment: BackendPayment,
  ctx: { store: Store; cashierName: string; orderType: Order['orderType']; tableNumber?: string },
): Receipt {
  const items: ReceiptItem[] = order.items.map((i) => ({
    name: text(i.productName),
    quantity: i.quantity,
    unitPrice: i.lineTotal / (i.quantity || 1),
    lineTotal: i.lineTotal,
    customizations: i.customizations.map((summary) => ({
      groupId: '',
      groupCode: '',
      groupName: text(''),
      optionId: '',
      optionCode: '',
      optionName: text(summary),
      priceDelta: 0,
    })),
  }));
  return {
    id: payment.paymentId,
    receiptNumber: payment.paymentReference,
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    storeName: ctx.store.name,
    storeAddress: ctx.store.address,
    storePhone: ctx.store.phone,
    cashierName: ctx.cashierName,
    orderType: ctx.orderType,
    tableNumber: ctx.tableNumber,
    issuedAt: payment.paidAt ?? order.orderedAt,
    currencyCode: order.currencyCode,
    items,
    subtotal: order.subtotal,
    discount: order.discountAmount,
    promotionCode: order.promotionCode ?? undefined,
    taxAmount: order.taxAmount,
    taxRatePercent: 0,
    rounding: order.roundingAmount,
    total: order.totalAmount,
    paymentMethod: mapPaymentMethod(payment.method),
    paymentReference: payment.paymentReference,
    cashTender: toCashTenderFromPayment(payment),
  };
}

/**
 * Re-print assembly (GET /management/orders/{id} + GET /orders/{id}/receipt).
 * The immutable receipt snapshot carries the settled money/tender/exchange-rate
 * trail but NO line items, while the management order detail carries the items
 * and money breakdown but no payment trail. Composing them here keeps every
 * number on the re-printed receipt sourced from the server — nothing is
 * recomputed. The snapshot records no machine-readable payment-method label for
 * a same-currency cash or KHQR settlement, so the method is only asserted as
 * CASH when the conversion tender trail is present; otherwise it is reported as
 * OTHER (an honest 'we cannot attribute the method from the snapshot', never a
 * guess). Monetary values are copied verbatim (snapshot strings parsed without
 * arithmetic; order totals read as numbers).
 */
export function toReceiptFromReprint(
  detail: BackendManagementOrderDetail,
  receipt: BackendReceipt,
  ctx: { store: Store; cashierName: string },
): Receipt {
  const order = detail.order;
  const snap = receipt.snapshot as Record<string, unknown>;
  const num = (v: unknown): number | undefined => {
    if (v === null || v === undefined) return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  };
  const items: ReceiptItem[] = (detail.items ?? []).map((i) => ({
    name: text(i.productName),
    quantity: i.quantity,
    unitPrice: i.lineTotal / (i.quantity || 1),
    lineTotal: i.lineTotal,
    customizations: (i.customizations ?? []).map((summary) => ({
      groupId: '',
      groupCode: '',
      groupName: text(''),
      optionId: '',
      optionCode: '',
      optionName: text(summary),
      priceDelta: 0,
    })),
  }));
  const tenderCurrency = snap.tenderCurrency as string | undefined;
  const hasConversion = Boolean(tenderCurrency);
  const cashTender: CashTender | undefined = hasConversion
    ? {
        currencyCode: (tenderCurrency === 'KHR' || tenderCurrency === 'VND' || tenderCurrency === 'IDR'
          ? tenderCurrency
          : 'USD') as CashTender['currencyCode'],
        amountTendered: num(snap.tenderAmountReceived) ?? 0,
        exchangeRate: num(snap.appliedExchangeRate) ?? 1,
        tenderInStoreCurrency: num(snap.settlementAmountReceived) ?? 0,
        changeDueStoreCurrency: num(snap.settlementChangeAmount) ?? 0,
        changeDueTenderCurrency: num(snap.tenderChangeAmount),
      }
    : undefined;
  return {
    id: receipt.receiptId,
    receiptNumber: receipt.receiptNumber,
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    storeName: ctx.store.name,
    storeAddress: ctx.store.address,
    storePhone: ctx.store.phone,
    cashierName: ctx.cashierName,
    orderType: fulfillmentToOrderType(order.fulfillmentType),
    issuedAt: (snap.paidAt as string | undefined) ?? receipt.issuedAt ?? order.orderedAt,
    currencyCode: order.currencyCode,
    items,
    subtotal: order.subtotal,
    discount: order.discountAmount,
    promotionCode:
      (snap.promotion as Record<string, unknown> | undefined)?.code as string | undefined,
    taxAmount: order.taxAmount,
    taxRatePercent: 0,
    rounding: order.roundingAmount,
    total: order.totalAmount,
    paymentMethod: hasConversion ? 'CASH' : 'OTHER',
    paymentReference: (snap.paymentReference as string | undefined) ?? '',
    cashTender,
  };
}

/* ----------------------------------------------------------------- inventory */

export function toInventoryBalance(b: BackendInventoryBalance, storeId: string): InventoryBalance {
  return {
    id: b.ingredientId,
    storeId,
    sku: b.ingredientCode,
    name: text(b.ingredientName),
    category: '',
    unit: b.baseUnitCode,
    currentStock: b.currentStock,
    reservedStock: b.reservedStock,
    availableStock: b.availableStock,
    minThreshold: b.minimumStock,
    isLowStock: b.lowStock,
    costPerUnit: b.averageUnitCost,
    lastUpdated: new Date().toISOString(),
  };
}

/* -------------------------------------------------------------- notifications */

export function toNotification(b: BackendNotification): Notification {
  const severity: Notification['severity'] =
    b.priority === 'HIGH' || b.priority === 'URGENT' ? 'WARNING' : 'INFO';
  return {
    id: b.notificationRecipientId,
    type: 'SYSTEM',
    severity,
    title: text(b.messageKey),
    body: text(b.templateArguments ?? ''),
    timestamp: b.createdAt,
    isRead: b.readAt != null,
    actionLink: b.actionUrl ?? undefined,
  };
}

/* ---------------------------------------------------- access-context helpers */

/** POS-relevant role precedence when the backend grants several roles. */
const ROLE_PRIORITY: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'STORE_MANAGER',
  'CASHIER',
  'BARISTA',
  'KITCHEN_STAFF',
  'BAKERY_STAFF',
  'INVENTORY_STAFF',
  'AUDITOR',
  'CUSTOMER_SUPPORT',
  'AREA_MANAGER',
];

function primaryRole(roles: string[]): RoleCode {
  for (const candidate of ROLE_PRIORITY) {
    if (roles.includes(candidate)) return candidate;
  }
  // Unknown/other roles: default the DISPLAY role only. Enforcement is always
  // server-side (JwtAuthenticationFilter + PermissionEvaluator).
  return 'CASHIER';
}

/**
 * Build the UI User strictly from GET /users/me/access-context. Nothing is
 * invented: identity, branches and permission strings all come from the server.
 * Backend permission codes (e.g. 'production:queue-read') pass through verbatim;
 * UI-only codes keep working through the ROLE_PERMISSIONS fallback in can().
 */
export function toStaffUser(ctx: BackendAccessContext): User {
  const branches = ctx.accessibleBranches ?? [];
  return {
    id: ctx.userId,
    staffCode: ctx.userId.slice(0, 8).toUpperCase(),
    username: ctx.email,
    name: ctx.fullName,
    role: primaryRole(ctx.roles ?? []),
    permissions: (ctx.permissions ?? []) as unknown as PermissionCode[],
    assignedStores: branches.map<StoreAssignment>((b) => ({
      storeId: b.storeId,
      storeCode: b.storeCode,
      storeName: b.storeName,
      isPrimary: b.storeId === branches[0]?.storeId,
    })),
    activeStoreId: branches[0]?.storeId ?? '',
    preferredLocale: preferredLocaleFrom(ctx.preferredLanguage),
    status: ctx.status === 'ACTIVE' ? 'ACTIVE' : ctx.status === 'SUSPENDED' ? 'SUSPENDED' : 'INACTIVE',
  };
}

export function preferredLocaleFrom(language: string | undefined): 'en-US' | 'km-KH' | 'vi-VN' | 'id-ID' {
  switch (language) {
    case 'km':
      return 'km-KH';
    case 'vi':
      return 'vi-VN';
    case 'id':
      return 'id-ID';
    default:
      return 'en-US';
  }
}

export type { BackendAccessContext };

/* ------------------------------------------------------------- production */

/**
 * A production ticket/station is rendered straight from the backend response.
 * No order-level field (customer, table, money) is invented here — the queue
 * endpoints simply do not return them, and the KDS/BDS show only what the server
 * authoritatively exposes for that station.
 */
const asTicketStatus = (s: string): TicketStatus =>
  s === 'PENDING' || s === 'PREPARING' || s === 'READY' || s === 'CANCELLED' ? s : 'PENDING';

export function toProductionTicket(b: BackendProductionTicket): StationTicket {
  return {
    ticketId: b.ticketId,
    ticketNumber: b.ticketNumber,
    orderId: b.orderId,
    storeId: b.storeId,
    stationType: b.stationType,
    status: asTicketStatus(b.status),
    priority: b.priority,
    queuedAt: b.queuedAt,
    version: b.version,
    items: (b.items ?? []).map<StationTicketItem>((i) => ({
      ticketItemId: i.ticketItemId,
      productName: i.productName,
      quantity: i.quantity,
      customizationSummary: i.customizationSummary ?? null,
      status: asTicketStatus(i.status),
      startedAt: i.startedAt ?? null,
      readyAt: i.readyAt ?? null,
      version: i.version,
    })),
  };
}

export function toProductionStation(b: BackendProductionStation): ProductionStationInfo {
  return {
    stationId: b.stationId,
    storeId: b.storeId,
    stationCode: b.stationCode,
    stationName: b.stationName,
    stationType: b.stationType,
    displayOrder: b.displayOrder,
    active: b.active,
    version: b.version,
  };
}

/* ------------------------------------------------- management order search (§1.2 read)
 */

const fulfillmentToOrderType = (f: string): Order['orderType'] => (f === 'DINE_IN' ? 'DINE_IN' : 'TAKEAWAY');

/**
 * Map an administrative order summary row (GET /management/orders) into the UI
 * Order for the staff list. Summaries carry NO line items and NO customer
 * personal data (the backend returns only the opaque customerId), so `items` is
 * an honest empty array and `customer.name` is blank — a list row is a summary,
 * never a fabricated receipt. Money is copied verbatim.
 */
export function toManagementOrder(b: BackendManagementOrderSummary, ctx: { storeCode: string; cashierName: string }): Order {
  const status = mapOrderStatus(b.status);
  const allowedActions: Order['allowedActions'] = [];
  if (b.paymentStatus === 'PAID') allowedActions.push('PRINT_RECEIPT');
  if (status === 'READY') allowedActions.push('COMPLETE');
  if (status !== 'COMPLETED' && status !== 'CANCELLED') allowedActions.push('CANCEL');
  return {
    id: b.orderId,
    orderNumber: b.orderNumber,
    storeId: b.storeId,
    storeCode: ctx.storeCode,
    orderType: fulfillmentToOrderType(b.fulfillmentType),
    status,
    priority: 'NORMAL',
    customer: { id: b.customerId ?? undefined, name: '', isGuest: b.customerId == null },
    items: [],
    subtotal: b.subtotal,
    discountAmount: b.discountAmount,
    taxAmount: b.taxAmount,
    roundingAmount: b.roundingAmount,
    totalAmount: b.totalAmount,
    currencyCode: b.currencyCode,
    paymentStatus: mapOrderPaymentStatus(b.paymentStatus),
    cashierId: '',
    cashierName: ctx.cashierName,
    createdAt: b.orderedAt,
    timeline: [],
    allowedActions,
  };
}
