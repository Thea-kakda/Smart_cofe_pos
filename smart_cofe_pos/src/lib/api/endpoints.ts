/**
 * Backend endpoint map (Checkpoint 11). Every path here was verified against the
 * Spring controllers in the BACKEND/smart-coffee-backend module (see the note on
 * each group). Where the POS UI expects a capability the backend does not expose,
 * the entry is left undefined and the calling code throws BackendGapError with the
 * exact string "BACKEND API GAP" rather than silently falling back to a mock.
 *
 * Auth note: the backend has NO HTTP CORS configuration and the refresh_token is
 * an httpOnly cookie scoped to /api/v1/auth. The frontend therefore calls
 * same-origin through the Vite /api proxy (see vite.config.ts), so these are
 * relative paths.
 */
export const ENDPOINTS = {
  AUTH: {
    LOGIN: '/api/v1/auth/login',
    LOGOUT: '/api/v1/auth/logout',
    REFRESH: '/api/v1/auth/refresh',
    ME: '/api/v1/users/me',
    ACCESS_CONTEXT: '/api/v1/users/me/access-context',
    // Locale persistence goes through the self-service profile update
    // (PUT /users/me, preferredLanguage). The backend accepts only the
    // persistable locales; callers must not assume vi/id are stored (see api-client).
    UPDATE_PROFILE: '/api/v1/users/me',
  },
  STORES: {
    LIST: '/api/v1/stores',
    DETAIL: (storeId: string) => `/api/v1/stores/${storeId}`,
  },
  CATALOG: {
    LIST: (storeId: string) => `/api/v1/stores/${storeId}/catalog`,
    PRODUCT_DETAILS: (storeId: string, productId: string) =>
      `/api/v1/stores/${storeId}/catalog/products/${productId}`,
    CATEGORIES: '/api/v1/categories',
  },
  CART: {
    CURRENT: '/api/v1/carts/current',
    ADD_ITEM: '/api/v1/carts/current/items',
    UPDATE_ITEM: (cartId: string, itemId: string) => `/api/v1/carts/${cartId}/items/${itemId}`,
    REMOVE_ITEM: (cartId: string, itemId: string) => `/api/v1/carts/${cartId}/items/${itemId}`,
    CLEAR: (cartId: string) => `/api/v1/carts/${cartId}/items`,
    // Advisory promotion quote for the caller's owned ACTIVE cart (Phase B1).
    PROMOTION_QUOTE: '/api/v1/carts/current/promotion/quote',
  },
  ORDERS: {
    CREATE: '/api/v1/orders',
    DETAIL: (orderId: string) => `/api/v1/orders/${orderId}`,
    // Staff order search (order:admin-read, store-scoped server-side).
    LIST: '/api/v1/management/orders',
    // Staff order detail with line items (order:admin-read, IDOR store re-check).
    DETAIL_ADMIN: (orderId: string) => `/api/v1/management/orders/${orderId}`,
    // Explicit admin commands only — the state machine exposes cancel/complete;
    // there is no generic status PATCH (order-item transitions stay a gap).
    CANCEL: (orderId: string) => `/api/v1/management/orders/${orderId}/cancel`,
    COMPLETE: (orderId: string) => `/api/v1/management/orders/${orderId}/complete`,
  },
  PRODUCTION: {
    QUEUE: (storeId: string, station: string) => `/api/v1/stores/${storeId}/production/${station}`,
    ITEM_START: (itemId: string) => `/api/v1/production/ticket-items/${itemId}/start`,
    ITEM_READY: (itemId: string) => `/api/v1/production/ticket-items/${itemId}/ready`,
    STATIONS: (storeId: string) => `/api/v1/management/stores/${storeId}/production/stations`,
  },
  PAYMENTS: {
    METHODS: '/api/v1/payment-methods',
    CASH: '/api/v1/payments/cash',
    KHQR: '/api/v1/payments/khqr',
    VERIFY_KHQR: (paymentId: string) => `/api/v1/payments/${paymentId}/verify`,
  },
  CURRENCY: {
    PREVIEW: '/api/v1/currency-conversions/preview',
  },
  RECEIPTS: {
    // §1.3: server-assembled immutable receipt snapshot(s) for an order.
    FOR_ORDER: (orderId: string) => `/api/v1/orders/${orderId}/receipt`,
  },
  INVENTORY: {
    LIST: (storeId: string) => `/api/v1/stores/${storeId}/inventory`,
    // §1.5: guarded manual stock adjustment (IN/OUT) + paginated movement ledger.
    ADJUSTMENTS: (storeId: string) => `/api/v1/stores/${storeId}/inventory/adjustments`,
    MOVEMENTS: (storeId: string) => `/api/v1/stores/${storeId}/inventory/movements`,
  },
  NOTIFICATIONS: {
    LIST: '/api/v1/notifications',
    UNREAD_COUNT: '/api/v1/notifications/unread-count',
    MARK_READ: (id: string) => `/api/v1/notifications/${id}/read`,
    MARK_ALL_READ: '/api/v1/notifications/read-all',
  },
  METRICS: {
    // §BI reports (read-only, store-scoped, date-bounded). sales-summary feeds
    // the daily-sales trend; there is still NO per-product top-selling or
    // aggregated production-queue endpoint, so those metrics stay a gap.
    SALES_SUMMARY: '/api/v1/management/reports/sales-summary',
  },
} as const;
