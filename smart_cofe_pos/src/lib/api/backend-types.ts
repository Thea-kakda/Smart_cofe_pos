/**
 * Backend DTO shapes (server JSON) used by the real POS HTTP client.
 * These mirror the Spring `*Response` records exactly — field-for-field — so
 * adapters can map them into the UI's existing domain types without the UI ever
 * inventing or recomputing a value. BigDecimal arrives as a JSON number and is
 * read for display only; no arithmetic is performed on it in the browser.
 */

export interface BackendCategory {
  categoryId: string;
  parentCategoryId: string | null;
  code: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  displayOrder: number;
}

export interface BackendBranchAccess {
  storeId: string;
  storeCode: string;
  storeName: string;
  timezone: string;
  defaultCurrency: string;
  defaultLanguage: string;
  active: boolean;
}

export interface BackendAccessContext {
  userId: string;
  fullName: string;
  email: string;
  preferredLanguage: string;
  status: string;
  roles: string[];
  permissions: string[];
  globalAccess: boolean;
  accessibleBranches: BackendBranchAccess[];
}

/** Public org StoreResponse (GET /stores, /stores/{id}). */
export interface BackendStore {
  storeId: string;
  storeCode: string;
  storeName: string;
  address: string | null;
  phone: string | null;
  timezone: string;
  defaultCurrency: string;
  defaultLanguage: string;
  open: boolean;
  active: boolean;
}

export interface BackendProductSummary {
  productId: string;
  productCode: string;
  categoryId: string;
  categoryName: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  price: number;
  currencyCode: string;
  available: boolean;
  preparationMinutes: number;
  customizable: boolean;
}

export interface BackendCustomizationOption {
  optionId: string;
  code: string;
  name: string;
  additionalPrice: number;
  available: boolean;
  /**
   * Slice 4B additive: per-product default flag. Projected ONLY from the V049
   * attachment row by EffectiveCustomizationResolver — never inferred here.
   */
  isDefault: boolean;
}

export interface BackendCustomizationGroup {
  groupId: string;
  code: string;
  name: string;
  selectionType: string;
  required: boolean;
  minimumSelections: number;
  maximumSelections: number | null;
  options: BackendCustomizationOption[];
  /** Slice 4B additive: declared default Option id, null = NO default (never infer one). */
  defaultOptionId: string | null;
}

/** Availability-aware variant row (CatalogVariantResponse) — sellable-facing only. */
export interface BackendCatalogVariant {
  variantId: string;
  code: string;
  name: string;
  price: number;
  currencyCode: string;
  active: boolean;
  orderable: boolean;
  inStock: boolean;
  reasonCodes: string[];
}

/** Availability-aware option value (CatalogOptionValueResponse). */
export interface BackendCatalogOptionValue {
  optionId: string;
  code: string;
  name: string;
  priceDelta: number;
  selectable: boolean;
  available: boolean;
  reasonCodes: string[];
}

/** Availability-aware option group (CatalogOptionGroupResponse). */
export interface BackendCatalogOptionGroup {
  groupId: string;
  code: string;
  name: string;
  required: boolean;
  selectionType: string;
  minimumSelections: number;
  maximumSelections: number | null;
  atLeastOneValidSelection: boolean;
  values: BackendCatalogOptionValue[];
}

export interface BackendProductDetails {
  productId: string;
  productCode: string;
  categoryId: string;
  categoryName: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  price: number;
  currencyCode: string;
  available: boolean;
  preparationMinutes: number;
  customizationGroups: BackendCustomizationGroup[];
  /* ---- Slice 3B/4B additive availability block (ProductDetailsResponse) ---- */
  visible: boolean;
  orderable: boolean;
  inStock: boolean;
  manualState: string;
  reasonCodes: string[];
  variants: BackendCatalogVariant[];
  optionAvailability: BackendCatalogOptionGroup[];
}

export interface BackendCartCustomization {
  groupId: string;
  optionId: string;
  groupName: string;
  optionName: string;
  quantity: number;
  additionalPrice: number;
}

export interface BackendCartItem {
  cartItemId: string;
  productId: string;
  productCode: string;
  productName: string;
  quantity: number;
  unitBasePrice: number;
  unitCustomizationPrice: number;
  lineTotal: number;
  note: string | null;
  customizations: BackendCartCustomization[];
  // Slice 4B.1: additive Variant identity from the backend snapshot. unitBasePrice
  // is already the authoritative Variant base price when a Variant is selected.
  // Null/undefined for product-level lines and for older responses.
  variantId?: string | null;
  variantCode?: string | null;
  variantName?: string | null;
  variantUnitPrice?: number | null;
}

export interface BackendCart {
  cartId: string;
  storeId: string;
  status: string;
  fulfillmentType: string;
  currencyCode: string;
  items: BackendCartItem[];
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  expiresAt: string;
  version: number;
}

export interface BackendOrderItem {
  orderItemId: string;
  productId: string;
  productName: string;
  quantity: number;
  lineSubtotal: number;
  lineDiscountAmount: number;
  lineTaxableAmount: number;
  lineTaxAmount: number;
  lineTotal: number;
  customizations: string[];
}

/**
 * Advisory quote from POST /api/v1/carts/current/promotion/quote. Never
 * authoritative: checkout re-reserves and re-prices server-side.
 */
export interface BackendPromotionQuote {
  promotionId: string | null;
  code: string | null;
  name: string | null;
  eligible: boolean;
  reasonCode: string | null;
  eligibleSubtotal: number;
  discountAmount: number;
  currencyCode: string;
  affectedCartItemIds: string[];
  promotionVersion: number;
}

export interface BackendOrder {
  orderId: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  currencyCode: string;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  deliveryFee: number;
  roundingAmount: number;
  totalAmount: number;
  totalQuantity: number;
  orderedAt: string;
  items: BackendOrderItem[];
  idempotentReplay: boolean;
  /** Persisted promotion snapshot (Phase B2); null/absent for unpromoted orders. */
  promotionId?: string | null;
  promotionCode?: string | null;
  promotionName?: string | null;
  promotionType?: string | null;
  promotionValue?: number | null;
  promotionEligibleSubtotal?: number | null;
  promotionDiscountAmount?: number | null;
  promotionVersion?: number | null;
}

/** Immutable conversion trail attached to a settled cash payment (CP5D). */
export interface BackendPaymentConversion {
  tenderCurrency: string;
  tenderAmountReceived: number;
  exchangeRateId: string | null;
  appliedExchangeRate: number | null;
  rateBaseCurrency: string | null;
  rateQuoteCurrency: string | null;
  exchangeRateInverted: boolean;
  settlementAmountReceived: number;
  settlementChangeAmount: number;
  tenderChangeAmount: number;
  changeCurrency: string;
  roundingAmount: number;
}

export interface BackendPayment {
  paymentId: string;
  paymentReference: string;
  orderId: string;
  method: string;
  status: string;
  currencyCode: string;
  amount: number;
  amountReceived: number;
  changeAmount: number;
  providerReference: string | null;
  qrPayload: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  failureCode: string | null;
  idempotentReplay: boolean;
  conversion: BackendPaymentConversion | null;
}

export interface BackendConversionPreview {
  sourceAmount: number;
  sourceCurrency: string;
  targetAmount: number;
  targetCurrency: string;
  exchangeRateId: string | null;
  appliedRate: number;
  baseCurrency: string;
  quoteCurrency: string;
  inversionUsed: boolean;
  rateSource: string;
  effectiveAt: string | null;
  validUntil: string | null;
  roundingMode: string;
  targetScale: number;
  serverTimestamp: string;
}

export interface BackendPaymentMethod {
  id: number;
  code: string;
  name: string;
  type: string;
}

export interface BackendProductionItem {
  ticketItemId: string;
  orderItemId: string;
  productName: string;
  quantity: number;
  customizationSummary: string | null;
  status: string;
  startedAt: string | null;
  readyAt: string | null;
  version: number;
}

export interface BackendProductionTicket {
  ticketId: string;
  ticketNumber: string;
  orderId: string;
  storeId: string;
  stationId: string;
  stationType: string;
  status: string;
  priority: string;
  queuedAt: string;
  items: BackendProductionItem[];
  version: number;
}

export interface BackendProductionStation {
  stationId: string;
  storeId: string;
  stationCode: string;
  stationName: string;
  stationType: string;
  displayOrder: number;
  active: boolean;
  version: number;
}

export interface BackendInventoryBalance {
  ingredientId: string;
  ingredientCode: string;
  ingredientName: string;
  baseUnitCode: string;
  currentStock: number;
  reservedStock: number;
  availableStock: number;
  minimumStock: number;
  averageUnitCost: number;
  lowStock: boolean;
  version: number;
}

export interface BackendNotification {
  notificationRecipientId: string;
  notificationId: string;
  type: string;
  category: string;
  messageKey: string;
  templateArguments: string | null;
  actionUrl: string | null;
  priority: string;
  createdAt: string;
  readAt: string | null;
}

/** Standard paginated envelope: { items, pagination }. */
export interface BackendPaginated<T> {
  items: T[];
  pagination: {
    page: number;
    size: number;
    totalElements: number;
    totalPages: number;
    first: boolean;
    last: boolean;
  };
}

/* ------------------------------------------- Full-stack wiring additions (§1.x) */

/** Management order summary row (GET /management/orders). No customer PII. */
export interface BackendManagementOrderSummary {
  orderId: string;
  orderNumber: string;
  storeId: string;
  customerId: string | null;
  source: string;
  fulfillmentType: string;
  status: string;
  paymentStatus: string;
  currencyCode: string;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  deliveryFee: number;
  roundingAmount: number;
  totalAmount: number;
  totalQuantity: number;
  orderedAt: string;
  updatedAt: string;
  version: number;
}

/**
 * Administrative order detail (GET /management/orders/{id}): the summary header
 * plus line items. Offered because the customer detail endpoint does not enforce
 * store-scoped authorization; it still omits customer personal data.
 */
export interface BackendManagementOrderDetail {
  order: BackendManagementOrderSummary;
  items: BackendOrderItem[];
}

/**
 * One immutable receipt (§1.3). {@code snapshot} is the settled document (money
 * breakdown + tender + exchange-rate trail) captured server-side; the POS renders
 * it verbatim and never recomputes. NOTE: the snapshot has no line items — an
 * itemised re-print also needs the order detail.
 */
export interface BackendReceipt {
  receiptId: string;
  receiptNumber: string;
  paymentId: string;
  orderId: string;
  storeId: string;
  status: string;
  snapshot: Record<string, unknown>;
  issuedAt: string | null;
  createdAt: string;
}

/** Result of an applied stock adjustment (§1.5 POST adjustments). */
export interface BackendInventoryAdjustment {
  transactionId: string;
  transactionNumber: string;
  storeId: string;
  ingredientId: string;
  type: string;
  direction: string;
  quantity: number;
  balanceBefore: number;
  balanceAfter: number;
  averageUnitCost: number;
  reason: string;
  balanceVersion: number;
}

/** One ledger line of the stock movement feed (§1.5 GET movements). */
export interface BackendStockMovement {
  transactionId: string;
  transactionNumber: string;
  transactionType: string;
  referenceType: string | null;
  referenceId: string | null;
  actorId: string | null;
  reason: string | null;
  occurredAt: string;
  ingredientId: string;
  ingredientCode: string;
  ingredientName: string;
  unitCode: string;
  delta: number;
  unitCost: number | null;
  balanceBefore: number;
  balanceAfter: number;
}

/** One (period, currency) sales bucket from GET /management/reports/sales-summary. */
export interface BackendSalesSummaryRow {
  period: string;
  currencyCode: string;
  orderCount: number;
  paidOrderCount: number;
  grossSales: number;
  discounts: number;
  tax: number;
  deliveryFees: number;
  rounding: number;
  netSales: number;
  averageOrderValue: number;
}

export interface BackendSalesSummaryReport {
  from: string;
  to: string;
  grouping: string;
  timezone: string;
  rows: BackendSalesSummaryRow[];
  truncated: boolean;
  metricBasis: string;
}
