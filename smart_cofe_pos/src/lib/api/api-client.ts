/**
 * Production API layer for the Staff POS (Checkpoint 11).
 *
 * Every function here calls the real Spring Boot backend through the shared
 * HTTP client (./http) and maps authoritative server JSON into the UI's domain
 * types via ./adapters. The mock transport (simulateNetworkDelay + mockDb) is
 * gone from every implemented flow.
 *
 * Where the backend does not yet expose a capability the UI expects, the
 * function throws BackendGapError with the exact phrase "BACKEND API GAP"
 * instead of returning fabricated data (order list / order status transitions,
 * receipt GET, inventory stock transactions, aggregated metrics). Those surfaces
 * are completed in later checkpoints; they never silently pretend to work.
 *
 * Financial integrity: money is only moved and displayed verbatim. The client
 * sends intent (ids, quantities, the physical tender as a decimal STRING) and
 * renders the server's response. No price, tax, rate or total is recomputed here.
 */

import { ApiResponse } from '../../types/api';
import { Category, CustomizationGroup, Product } from '../../types/product';
import { Store } from '../../types/store';
import { Order, OrderItemStatus, OrderPriority, OrderStatus, OrderType, ProductionStation } from '../../types/order';
import { CashTender, Payment } from '../../types/payment';
import { Receipt } from '../../types/receipt';
import { InventoryBalance, InventoryMovementType } from '../../types/inventory';
import { Notification } from '../../types/notification';
import { ProductionMetrics, TopSellingProduct } from '../../types/metrics';
import {
  authLogin,
  authLogout,
  ApiError,
  BackendGapError,
  idempotencyKey,
  refreshSession,
  api,
  type AuthSession,
} from './http';
import { ENDPOINTS } from './endpoints';
import { checkoutFields } from '../cart/promotion';
import {
  toCategory,
  toInventoryBalance,
  toManagementOrder,
  toNotification,
  toProduct,
  toProductDetails,
  toProductionStation,
  toProductionTicket,
  toStore,
  toServerCart,
  type ProductDetailsBundle,
  type ServerCart,
} from './adapters';
import { ProductionStationInfo, StationTicket } from '../../types/production';
import {
  BackendAccessContext,
  BackendCart,
  BackendCategory,
  BackendConversionPreview,
  BackendInventoryAdjustment,
  BackendInventoryBalance,
  BackendManagementOrderDetail,
  BackendManagementOrderSummary,
  BackendNotification,
  BackendOrder,
  BackendPaginated,
  BackendPayment,
  BackendPaymentMethod,
  BackendProductDetails,
  BackendProductSummary,
  BackendProductionStation,
  BackendProductionTicket,
  BackendPromotionQuote,
  BackendReceipt,
  BackendSalesSummaryReport,
  BackendStockMovement,
  BackendStore,
} from './backend-types';

function wrapResponse<T>(data: T): ApiResponse<T> {
  return {
    success: true,
    data,
    requestId: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
  };
}

/* ----------------------------------------------------------------------- auth */

export const authApi = {
  /** Email + password login. Stores the access token; refresh cookie rides along. */
  async login(email: string, password: string): Promise<ApiResponse<AuthSession>> {
    const session = await authLogin({ email, password });
    return wrapResponse(session);
  },
  /** Restore a session from the httpOnly refresh cookie (no-op if absent). */
  async restore(): Promise<AuthSession | null> {
    return refreshSession();
  },
  /**
   * Authoritative per-user access context (roles, resolved permissions, branch
   * list). The UI never trusts a locally stored storeId or permission set.
   */
  async getAccessContext(): Promise<ApiResponse<BackendAccessContext>> {
    const ctx = await api.get<BackendAccessContext>(ENDPOINTS.AUTH.ACCESS_CONTEXT);
    return wrapResponse(normalizeAccessContext(ctx));
  },
  async logout(): Promise<ApiResponse<{ success: boolean }>> {
    await authLogout();
    return wrapResponse({ success: true });
  },
  /**
   * Persist the acting user's preferred language via the self-service profile
   * update (PUT /users/me). The backend accepts only the server-persistable
   * locales (en/en-US, km/km-KH); vi/id have no language code there, so they are
   * reported as a BackendGapError and the caller keeps a session-level preference
   * — the UI never pretends a non-persistable locale was stored.
   */
  async updatePreferredLocale(locale: string): Promise<ApiResponse<{ success: boolean }>> {
    if (!/^(en|km)(-[A-Za-z]{2})?$/.test(locale)) {
      throw new BackendGapError(
        `auth.updatePreferredLocale (${locale} is not a server-persistable locale; backend stores en/km only)`,
      );
    }
    await api.put(ENDPOINTS.AUTH.UPDATE_PROFILE, { preferredLanguage: locale });
    return wrapResponse({ success: true });
  },
};

function normalizeAccessContext(ctx: BackendAccessContext): BackendAccessContext {
  return {
    ...ctx,
    roles: Array.from(ctx.roles ?? []),
    permissions: Array.from(ctx.permissions ?? []),
    accessibleBranches: ctx.accessibleBranches ?? [],
  };
}

/* --------------------------------------------------------------------- stores */

export const storeApi = {
  /** Public store directory (GET /stores, paginated — resolved to a flat list). */
  async listStores(): Promise<ApiResponse<Store[]>> {
    const page = await api.get<BackendPaginated<BackendStore>>(ENDPOINTS.STORES.LIST, {
      query: { size: 200 },
    });
    return wrapResponse(page.items.map(toStore));
  },
  async getStore(storeId: string): Promise<ApiResponse<Store>> {
    const store = await api.get<BackendStore>(ENDPOINTS.STORES.DETAIL(storeId));
    return wrapResponse(toStore(store));
  },
};

/* -------------------------------------------------------------------- catalog */

export const productApi = {
  async getCategories(): Promise<ApiResponse<Category[]>> {
    const list = await api.get<BackendCategory[]>(ENDPOINTS.CATALOG.CATEGORIES);
    return wrapResponse(list.map(toCategory));
  },
  /**
   * Per-branch effective catalog. The backend is the single source of truth for
   * price, availability and currency; a sold-out / unavailable product is
   * reflected directly from the response, never overridden client-side.
   */
  async getProducts(storeId: string, opts?: { search?: string; categoryId?: string }): Promise<ApiResponse<Product[]>> {
    const products: Product[] = [];
    let page = 0;
    // Resolve pagination fully; guard against an unbounded loop.
    for (let guard = 0; guard < 50; guard += 1) {
      const result = await api.get<BackendPaginated<BackendProductSummary>>(ENDPOINTS.CATALOG.LIST(storeId), {
        query: { page, size: 100, search: opts?.search, categoryId: opts?.categoryId, availableOnly: false },
      });
      products.push(...result.items.map(toProduct));
      if (result.pagination.last) break;
      page += 1;
    }
    return wrapResponse(products);
  },
  /** Product detail + its customization groups (server-resolved, price authoritative). */
  async getProductDetails(storeId: string, productId: string): Promise<ApiResponse<ProductDetailsBundle>> {
    const details = await api.get<BackendProductDetails>(ENDPOINTS.CATALOG.PRODUCT_DETAILS(storeId, productId));
    return wrapResponse(toProductDetails(details));
  },
};

/* ----------------------------------------------------------------------- cart */

/**
 * Server-side cart, keyed by the authenticated user + branch. The POS never
 * computes a subtotal, tax or total: it renders exactly what the backend returns
 * after every mutation.
 */
export interface AddCartItemInput {
  storeId: string;
  productId: string;
  /** Slice 4B: chosen variant UUID; null/undefined = no variant (product-level item). */
  variantId?: string | null;
  quantity: number;
  note?: string;
  customizations?: Array<{ groupId: string; optionId: string; quantity: number }>;
}

export const cartApi = {
  async getCurrentCart(storeId: string): Promise<ApiResponse<ServerCart>> {
    const cart = await api.get<BackendCart>(ENDPOINTS.CART.CURRENT, { query: { storeId } });
    return wrapResponse(toServerCart(cart));
  },
  async addItem(input: AddCartItemInput): Promise<ApiResponse<ServerCart>> {
    const cart = await api.post<BackendCart>(ENDPOINTS.CART.ADD_ITEM, {
      storeId: input.storeId,
      productId: input.productId,
      variantId: input.variantId ?? null,
      quantity: input.quantity,
      note: input.note ?? null,
      customizations: input.customizations ?? [],
    });
    return wrapResponse(toServerCart(cart));
  },
  async updateItemQuantity(cartId: string, itemId: string, quantity: number): Promise<ApiResponse<ServerCart>> {
    const cart = await api.patch<BackendCart>(ENDPOINTS.CART.UPDATE_ITEM(cartId, itemId), { quantity });
    return wrapResponse(toServerCart(cart));
  },
  async removeItem(cartId: string, itemId: string): Promise<ApiResponse<ServerCart>> {
    const cart = await api.delete<BackendCart>(ENDPOINTS.CART.REMOVE_ITEM(cartId, itemId));
    return wrapResponse(toServerCart(cart));
  },
  async clearCart(cartId: string): Promise<ApiResponse<ServerCart>> {
    const cart = await api.delete<BackendCart>(ENDPOINTS.CART.CLEAR(cartId));
    return wrapResponse(toServerCart(cart));
  },
  /**
   * Advisory promotion quote against the caller's owned ACTIVE cart. No
   * redemption is written and usage is never consumed here; checkout reserves
   * and re-prices authoritatively.
   */
  async quotePromotion(input: { storeId: string; promotionCode: string }): Promise<ApiResponse<BackendPromotionQuote>> {
    const quote = await api.post<BackendPromotionQuote>(ENDPOINTS.CART.PROMOTION_QUOTE, {
      storeId: input.storeId,
      promotionCode: input.promotionCode,
    });
    return wrapResponse(quote);
  },
};

/* --------------------------------------------------------------------- orders */

export interface CheckoutInput {
  cartId: string;
  fulfillmentType: string;
  specialInstructions?: string;
  /** Revalidated and reserved server-side; never a client-side discount. */
  promotionCode?: string;
}

export const orderApi = {
  /**
   * Checkout the server cart into an order. The client sends NO money — prices,
   * tax and station routing are recomputed authoritatively on the server. A
   * UUID Idempotency-Key makes retries safe.
   */
  async checkout(input: CheckoutInput, idempotencyKeyOverride?: string): Promise<ApiResponse<BackendOrder>> {
    const order = await api.post<BackendOrder>(
      ENDPOINTS.ORDERS.CREATE,
      checkoutFields(input),
      { headers: { 'Idempotency-Key': idempotencyKeyOverride ?? idempotencyKey() } },
    );
    return wrapResponse(order);
  },

  /**
   * Best-effort authoritative order read. Backend resolves the customer profile
   * from the acting user, so a staff account without a customer profile may not
   * retrieve an arbitrary order here — failures propagate as ApiError.
   */
  async getOrder(orderId: string): Promise<ApiResponse<BackendOrder>> {
    const order = await api.get<BackendOrder>(ENDPOINTS.ORDERS.DETAIL(orderId));
    return wrapResponse(order);
  },

  /**
   * Staff order search (GET /management/orders, order:admin-read, store-scoped
   * server-side). Returns summary rows: no line items and no customer PII,
   * because the administrative projection deliberately omits them.
   */
  async listOrders(
    filters?: {
      storeId?: string;
      status?: OrderStatus;
      paymentStatus?: string;
      search?: string;
      page?: number;
      size?: number;
    },
  ): Promise<ApiResponse<Order[]>> {
    const page = await api.get<BackendPaginated<BackendManagementOrderSummary>>(ENDPOINTS.ORDERS.LIST, {
      query: {
        storeId: filters?.storeId,
        status: filters?.status,
        paymentStatus: filters?.paymentStatus,
        orderNumber: filters?.search,
        page: filters?.page ?? 0,
        size: filters?.size ?? 100,
      },
    });
    return wrapResponse(page.items.map((s) => toManagementOrder(s, { storeCode: '', cashierName: '' })));
  },

  /**
   * Staff order detail with line items (GET /management/orders/{id},
   * order:admin-read). The order's store is re-checked against the caller's scope
   * server-side (IDOR guard) — a store-scoped manager cannot read another
   * branch's order. Used for the itemised re-print (paired with getReceipts) and
   * any management view that needs the lines the summary omits.
   */
  async getManagementOrder(orderId: string): Promise<ApiResponse<BackendManagementOrderDetail>> {
    const detail = await api.get<BackendManagementOrderDetail>(ENDPOINTS.ORDERS.DETAIL_ADMIN(orderId));
    return wrapResponse(detail);
  },

  /**
   * Cancel command (POST /management/orders/{id}/cancel, order:admin-write). A
   * non-blank reason is mandatory; an active ingredient reservation is released
   * server-side. Already-cancelled orders replay idempotently (200); an illegal
   * transition is a 409. This is one of only two order-level admin mutations the
   * state machine exposes — there is no generic status PATCH.
   */
  async cancelOrder(
    orderId: string,
    reason: string,
    idempotencyKeyOverride?: string,
  ): Promise<ApiResponse<BackendOrder>> {
    const order = await api.post<BackendOrder>(
      ENDPOINTS.ORDERS.CANCEL(orderId),
      { reason },
      { headers: { 'Idempotency-Key': idempotencyKeyOverride ?? idempotencyKey() } },
    );
    return wrapResponse(order);
  },

  /**
   * Complete command (POST /management/orders/{id}/complete) — handover of a
   * READY order. Already-completed orders replay idempotently (200).
   */
  async completeOrder(orderId: string, idempotencyKeyOverride?: string): Promise<ApiResponse<BackendOrder>> {
    const order = await api.post<BackendOrder>(
      ENDPOINTS.ORDERS.COMPLETE(orderId),
      undefined,
      { headers: { 'Idempotency-Key': idempotencyKeyOverride ?? idempotencyKey() } },
    );
    return wrapResponse(order);
  },

  /**
   * BACKEND API GAP: order-ITEM status transitions are not a REST mutation — the
   * KDS/BDS production flow is driven by production ticket-items (Checkpoint 13),
   * not an order-item PATCH. Order-level changes use cancelOrder/completeOrder.
   */
  async updateItemStatus(
    _orderId: string,
    _itemId: string,
    _status: OrderItemStatus,
    _priority?: OrderPriority,
  ): Promise<ApiResponse<Order>> {
    throw new BackendGapError(
      'orderApi.updateItemStatus (order item status transition — driven by production ticket-items)',
    );
  },
};

/* ---------------------------------------------------------------- production */

/**
 * Real production integration (Checkpoint 13). KDS/BDS read the authoritative
 * station queue and drive Start/Ready against the backend ticket-item endpoints.
 * A station is selected by its server `stationType` (BARISTA/KITCHEN/BAKERY/…);
 * the branch-unique `stationCode` is discovered from the server, never assumed.
 * Start/Ready carry a UUID Idempotency-Key so a double-tap or a retry is safe.
 */
export const productionApi = {
  /** Protected station discovery for the branch (active stations by default). */
  async listStations(storeId: string): Promise<ApiResponse<ProductionStationInfo[]>> {
    const stations = await api.get<BackendProductionStation[]>(ENDPOINTS.PRODUCTION.STATIONS(storeId));
    return wrapResponse(stations.map(toProductionStation));
  },
  /** Authoritative queue of PENDING/PREPARING tickets for a station type. */
  async getQueue(storeId: string, stationType: string): Promise<ApiResponse<StationTicket[]>> {
    const tickets = await api.get<BackendProductionTicket[]>(
      ENDPOINTS.PRODUCTION.QUEUE(storeId, stationType),
    );
    return wrapResponse(tickets.map(toProductionTicket));
  },
  async startItem(ticketItemId: string, idempotencyKeyOverride?: string): Promise<ApiResponse<StationTicket>> {
    const ticket = await api.post<BackendProductionTicket>(
      ENDPOINTS.PRODUCTION.ITEM_START(ticketItemId),
      undefined,
      { headers: { 'Idempotency-Key': idempotencyKeyOverride ?? idempotencyKey() } },
    );
    return wrapResponse(toProductionTicket(ticket));
  },
  async readyItem(ticketItemId: string, idempotencyKeyOverride?: string): Promise<ApiResponse<StationTicket>> {
    const ticket = await api.post<BackendProductionTicket>(
      ENDPOINTS.PRODUCTION.ITEM_READY(ticketItemId),
      undefined,
      { headers: { 'Idempotency-Key': idempotencyKeyOverride ?? idempotencyKey() } },
    );
    return wrapResponse(toProductionTicket(ticket));
  },
};

/* ------------------------------------------------------------------- payments */

export interface CashPaymentInput {
  orderId: string;
  storeId: string;
  /** Physical cash handed over, as a decimal STRING in tenderCurrency (never a float). */
  amountReceived: string;
  tenderCurrency: string;
}

export const paymentApi = {
  async listPaymentMethods(): Promise<ApiResponse<BackendPaymentMethod[]>> {
    const methods = await api.get<BackendPaymentMethod[]>(ENDPOINTS.PAYMENTS.METHODS);
    return wrapResponse(methods);
  },
  /**
   * Read-only conversion preview. Returns the backend's authoritative trail
   * (selected rate, direction, rounding, result). It reserves nothing and is
   * never trusted as a settlement value.
   */
  async previewConversion(input: {
    storeId: string;
    sourceCurrency: string;
    targetCurrency: string;
    amount: string;
  }): Promise<ApiResponse<BackendConversionPreview>> {
    const preview = await api.post<BackendConversionPreview>(ENDPOINTS.CURRENCY.PREVIEW, {
      storeId: input.storeId,
      sourceCurrency: input.sourceCurrency,
      targetCurrency: input.targetCurrency,
      amount: input.amount,
    });
    return wrapResponse(preview);
  },
  /**
   * Cash payment (Checkpoint 5C/12). Sends only the physical tender and its
   * currency; the backend derives settlement value, change and rounding from the
   * authoritative active rate and returns the immutable snapshot.
   */
  async processCash(input: CashPaymentInput, idempotencyKeyOverride?: string): Promise<ApiResponse<BackendPayment>> {
    const payment = await api.post<BackendPayment>(
      ENDPOINTS.PAYMENTS.CASH,
      {
        orderId: input.orderId,
        storeId: input.storeId,
        amountReceived: input.amountReceived,
        tenderCurrency: input.tenderCurrency,
      },
      { headers: { 'Idempotency-Key': idempotencyKeyOverride ?? idempotencyKey() } },
    );
    return wrapResponse(payment);
  },
  async createKhqr(orderId: string, idempotencyKeyOverride?: string): Promise<ApiResponse<BackendPayment>> {
    const payment = await api.post<BackendPayment>(
      ENDPOINTS.PAYMENTS.KHQR,
      { orderId },
      { headers: { 'Idempotency-Key': idempotencyKeyOverride ?? idempotencyKey() } },
    );
    return wrapResponse(payment);
  },
  async verifyKhqr(paymentId: string): Promise<ApiResponse<BackendPayment>> {
    const payment = await api.post<BackendPayment>(ENDPOINTS.PAYMENTS.VERIFY_KHQR(paymentId));
    return wrapResponse(payment);
  },
};

/* ------------------------------------------------------------------- receipts */

export const receiptApi = {
  /**
   * Immutable receipts for an order (GET /orders/{id}/receipt, §1.3). Available
   * to the owning customer or staff holding order:admin-read within the order's
   * store scope. Each snapshot is the settled document (money breakdown, tender,
   * exchange-rate trail) captured server-side at payment time and is rendered
   * verbatim — never recomputed. An empty list means the order has no settled
   * payment yet. NOTE: the snapshot carries no line items; an itemised re-print
   * pairs this receipt with the order detail (orderApi.getOrder).
   */
  async getReceipts(orderId: string): Promise<ApiResponse<BackendReceipt[]>> {
    const receipts = await api.get<BackendReceipt[]>(ENDPOINTS.RECEIPTS.FOR_ORDER(orderId));
    return wrapResponse(receipts);
  },
};

/* ----------------------------------------------------------------- inventory */

export const inventoryApi = {
  async list(storeId: string): Promise<ApiResponse<InventoryBalance[]>> {
    const balances = await api.get<BackendInventoryBalance[]>(ENDPOINTS.INVENTORY.LIST(storeId));
    return wrapResponse(balances.map((b) => toInventoryBalance(b, storeId)));
  },
  /**
   * Apply a manual stock adjustment (POST /stores/{id}/inventory/adjustments,
   * §1.5, permission inventory:adjust + the store scope). The UI's movement type
   * and signed delta map onto the backend's IN/OUT direction and ledger type; the
   * server guards against dropping stock into reserved or negative territory
   * (returns 409 INSUFFICIENT_STOCK) and writes the ledger + audit entry. Money is
   * never involved — quantity and reason only; unitCost is left to the server's
   * moving average unless a valued stock-in states it.
   */
  async recordTransaction(params: {
    storeId: string;
    ingredientId: string;
    type: InventoryMovementType;
    quantityDelta: number;
    reason: string;
  }): Promise<ApiResponse<BackendInventoryAdjustment>> {
    const direction =
      params.type === 'STOCK_IN'
        ? 'IN'
        : params.type === 'ADJUSTMENT'
          ? params.quantityDelta >= 0
            ? 'IN'
            : 'OUT'
          : 'OUT';
    const body = {
      ingredientId: params.ingredientId,
      direction,
      quantity: Math.abs(params.quantityDelta),
      reason: params.reason,
      type: ADJUSTMENT_TYPE[params.type],
    };
    const res = await api.post<BackendInventoryAdjustment>(
      ENDPOINTS.INVENTORY.ADJUSTMENTS(params.storeId),
      body,
    );
    return wrapResponse(res);
  },
  /**
   * Paginated stock movement ledger (GET /stores/{id}/inventory/movements, §1.5).
   * Newest-first; rows are rendered straight from the server (no re-derivation).
   */
  async listMovements(
    storeId: string,
    opts?: { type?: string; ingredientId?: string; page?: number; size?: number },
  ): Promise<ApiResponse<BackendPaginated<BackendStockMovement>>> {
    const page = await api.get<BackendPaginated<BackendStockMovement>>(ENDPOINTS.INVENTORY.MOVEMENTS(storeId), {
      query: {
        type: opts?.type,
        ingredientId: opts?.ingredientId,
        page: opts?.page ?? 0,
        size: opts?.size ?? 50,
      },
    });
    return wrapResponse(page);
  },
};

/** UI movement type → backend ledger type (note DAMAGE → DAMAGED). */
const ADJUSTMENT_TYPE: Record<InventoryMovementType, string> = {
  STOCK_IN: 'STOCK_IN',
  ADJUSTMENT: 'ADJUSTMENT',
  RETURN: 'RETURN',
  DAMAGE: 'DAMAGED',
};

/* -------------------------------------------------------------- notifications */

export const notificationApi = {
  async list(options?: { retry?: boolean }): Promise<ApiResponse<Notification[]>> {
    // retry:false is used by the notification poller: a scheduled tick must
    // make exactly ONE request; the transport-level retry belongs to
    // user-initiated calls only.
    const page = await api.get<BackendPaginated<BackendNotification>>(ENDPOINTS.NOTIFICATIONS.LIST, {
      query: { size: 50 },
      retry: options?.retry,
    });
    return wrapResponse(page.items.map(toNotification));
  },
  async unreadCount(): Promise<ApiResponse<number>> {
    const res = await api.get<{ unreadCount: number }>(ENDPOINTS.NOTIFICATIONS.UNREAD_COUNT);
    return wrapResponse(res.unreadCount);
  },
  async markRead(notifId: string): Promise<ApiResponse<{ success: boolean }>> {
    await api.patch<void>(ENDPOINTS.NOTIFICATIONS.MARK_READ(notifId));
    return wrapResponse({ success: true });
  },
  async markAllRead(): Promise<ApiResponse<{ success: boolean }>> {
    await api.patch<void>(ENDPOINTS.NOTIFICATIONS.MARK_ALL_READ);
    return wrapResponse({ success: true });
  },
};

/* -------------------------------------------------------------------- metrics */

export const metricsApi = {
  /**
   * BACKEND API GAP: no aggregated production-metrics endpoint. The dashboard
   * must not render fabricated KPIs.
   */
  async getProductionMetrics(_storeId?: string): Promise<ApiResponse<ProductionMetrics>> {
    throw new BackendGapError('metricsApi.getProductionMetrics (aggregated production metrics)');
  },
  async getTopSellingProducts(
    _startDate?: string,
    _endDate?: string,
    _storeId?: string,
    _limit?: number,
  ): Promise<ApiResponse<TopSellingProduct[]>> {
    throw new BackendGapError('metricsApi.getTopSellingProducts (top-selling report)');
  },
};

/**
 * Ordered list of the "BACKEND API GAP" capabilities that REMAIN after the
 * full-stack wiring pass, for the CP15 removal audit. Endpoints the UI now uses
 * for real (order search/detail, cancel/complete commands, receipt re-print,
 * inventory adjustment + ledger, en/km locale persistence) have been removed
 * from this list — they are wired, not gaps. What is left is genuinely absent
 * server-side and is surfaced as an honest empty/disabled state, never mocked.
 */
export const KNOWN_BACKEND_GAPS: string[] = [
  'orderApi.updateItemStatus (order-item status is driven by production ticket-items, not a REST mutation)',
  'metricsApi.getProductionMetrics (no aggregated production-metrics endpoint)',
  'metricsApi.getTopSellingProducts (sales-summary is per-period, not per-product)',
  'authApi.updatePreferredLocale for vi/id (backend persists en/km only)',
];

export { ApiError, BackendGapError };
