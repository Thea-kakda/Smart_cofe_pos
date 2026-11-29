import { LocalizedText } from './locale';
import { ProductionStation } from './order';

export interface Category {
  id: string;
  code: string;
  name: LocalizedText;
  iconName: string;
  sortOrder: number;
}

export type CustomizationSelectionType = 'SINGLE' | 'MULTIPLE';

export interface CustomizationOption {
  id: string;
  code: string;
  name: LocalizedText;
  priceDelta: number; // in store currency decimal
  /**
   * Backend-declared per-product default ONLY (Slice 4B). The server projects
   * it from the V049 attachment row; the POS never sets it from position, price
   * or availability heuristics.
   */
  isDefault?: boolean;
  isAvailable: boolean;
}

export interface CustomizationGroup {
  id: string;
  code: string;
  name: LocalizedText;
  selectionType: CustomizationSelectionType;
  isRequired: boolean;
  minSelections?: number;
  maxSelections?: number;
  options: CustomizationOption[];
  /**
   * Slice 4B: the product's declared default Option id, straight from the
   * backend. null/undefined = NO declared default — a required group then stays
   * UNSELECTED until the cashier chooses; never fall back to first/cheapest.
   */
  defaultOptionId?: string | null;
}

/**
 * Slice 4B: availability-aware variant projection (CatalogVariantResponse).
 * Price is the authoritative variant price — when a variant is chosen it REPLACES
 * the product base price, it is never added on top of it.
 */
export interface ProductVariant {
  id: string;
  code: string;
  name: LocalizedText;
  price: number;
  currencyCode: string;
  active: boolean;
  orderable: boolean;
  inStock: boolean;
  reasonCodes: string[];
}

/**
 * Slice 4B: per-option availability verdict merged from the optionAvailability
 * projection (CatalogOptionValueResponse) onto its customization option.
 */
export interface OptionAvailability {
  optionId: string;
  selectable: boolean;
  available: boolean;
  reasonCodes: string[];
}

export interface GroupAvailability {
  groupId: string;
  atLeastOneValidSelection: boolean;
  values: OptionAvailability[];
}

export interface Product {
  id: string;
  sku: string;
  name: LocalizedText;
  description: LocalizedText;
  categoryId: string;
  station: ProductionStation;
  basePrice: number; // e.g., 3.50 USD or 14000 KHR
  imageUrl: string;
  isAvailable: boolean;
  isSoldOut?: boolean;
  estimatedPrepTimeMinutes: number;
  customizationGroupIds: string[];
  promotionBadge?: LocalizedText;
  tags?: string[];
}

/**
 * Contract aliases for the two server mappings that both satisfy the structural
 * Product interface but mean different things on the client:
 *
 *   - ProductListItem — toProduct() over a catalog summary. It INTENTIONALLY
 *     carries NO customizationGroupIds (the list response does not define them).
 *   - ProductDetails — toProductDetails() over GET /stores/{id}/catalog/products/{id}.
 *     It is the ONLY authoritative mapping: customizationGroupIds and the
 *     store-override price are populated by the backend.
 *
 * TypeScript cannot enforce the distinction (both are structurally identical
 * Products; a branded type would ripple through every Product consumer across
 * the app for zero runtime safety), so the invariant is enforced behaviorally:
 * adapters.test.ts pins the mapping difference and pos-customization-flow.test.ts
 * pins that the customization modal is opened with ProductDetails, NEVER with
 * a ProductListItem. A customization modal must receive the authoritative
 * product-details response, never the catalog list item.
 */
export type ProductListItem = Product;
/**
 * Slice 4B: ProductDetails graduates from a bare alias of Product into the
 * authoritative details contract — it still satisfies Product (every existing
 * consumer keeps compiling) and additionally carries the availability block and
 * the variant/option projections. The modal and the add-item flow MUST receive
 * this shape, never a ProductListItem (see the invariant above).
 */
export interface ProductDetails extends Product {
  /** Channel visibility (hidden products are 404 server-side; kept for parity). */
  visible?: boolean;
  /** Merged channel + availability orderability verdict — gate before selling. */
  orderable?: boolean;
  inStock?: boolean;
  /** Backend manual availability state enum name (e.g. 'NORMAL' / 'SOLD_OUT'). */
  manualState?: string;
  /** Stable product-level reason codes (AvailabilityReason / CatalogChannelReason). */
  reasonCodes?: string[];
  /** Variants projected from product details; empty = product has no variants. */
  variants?: ProductVariant[];
  /** Per-group option availability merged from the optionAvailability block. */
  optionAvailability?: GroupAvailability[];
}

export interface ProductAvailability {
  productId: string;
  storeId: string;
  isAvailable: boolean;
  isSoldOut: boolean;
  stockRemaining?: number;
}
