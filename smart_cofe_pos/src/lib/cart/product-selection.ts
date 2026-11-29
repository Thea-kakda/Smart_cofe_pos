/**
 * Slice 4B — pure product-selection state for the POS selling flow.
 *
 * Every decision that used to be made inline in the modal lives here as a pure
 * function so it is directly testable under plain node:test (the project has no
 * DOM test framework) and so the RULES are stated once:
 *
 *   - A default is ONLY ever what the backend declared (group.defaultOptionId /
 *     option.isDefault, projected from the V049 attachment row by
 *     EffectiveCustomizationResolver). Declared default + available → preselect.
 *     Declared default but unavailable → RETAIN it visibly as invalid and force a
 *     reselection; never silently replace it. No declared default → the group
 *     (required or optional) starts unselected. First/cheapest/first-available
 *     fallbacks are forbidden by contract.
 *   - Variants come straight from product details. When a product has variants
 *     the cashier MUST pick one that is orderable; a chosen variant's price
 *     REPLACES the base price (never adds to it).
 *   - Money is advisory here: the preview sums with scaled-integer arithmetic
 *     (no float drift) and the server's cart response remains the ONLY
 *     authoritative figure after the add.
 *   - Add requests carry IDS AND QUANTITIES ONLY (backend UUID contract);
 *     names, prices and availability are never submitted.
 */
import type {
  CustomizationGroup,
  CustomizationOption,
  GroupAvailability,
  ProductDetails,
  ProductVariant,
} from '../../types/product';
import type { LocalizedText } from '../../types/locale';
import { buildCustomizationPayload } from '../cart/sugar-selection';

/* ------------------------------------------------------------------ state */

export interface SelectionState {
  /** groupId -> selected optionIds (server UUIDs only). */
  selectedMap: Record<string, string[]>;
  /**
   * groupId -> retained-but-invalid optionId: a declared default that turned out
   * unavailable. Rendered as invalid until the cashier reselects; blocks confirm.
   */
  invalidDefault: Record<string, string>;
  /** Chosen variantId or null. null with a non-empty variant list = still required. */
  variantId: string | null;
}

export function emptySelectionState(): SelectionState {
  return { selectedMap: {}, invalidDefault: {}, variantId: null };
}

function isOptionAvailable(group: CustomizationGroup, optionId: string): boolean {
  return group.options.some((o) => o.id === optionId && o.isAvailable);
}

/**
 * Initialize the modal state STRICTLY from the authoritative product-details
 * projection (user rule, verbatim):
 *   declared default + available        -> preselect it
 *   declared default but unavailable    -> retain visibly as invalid, require reselection
 *   required group without a default    -> leave unselected
 *   optional group without a default    -> leave unselected
 *   no declared default at all          -> NOTHING is flagged isDefault; never infer.
 */
export function initSelectionState(applicableGroups: CustomizationGroup[]): SelectionState {
  const state = emptySelectionState();
  applicableGroups.forEach((grp) => {
    const declared = grp.defaultOptionId;
    if (!declared) return;
    if (!grp.options.some((o) => o.id === declared)) return; // declared but not in the effective set
    if (isOptionAvailable(grp, declared)) {
      state.selectedMap[grp.id] = [declared];
    } else {
      state.invalidDefault[grp.id] = declared;
    }
  });
  return state;
}

/**
 * SINGLE: replaces the choice (and clears any retained invalid default).
 * MULTIIPLE: toggles, honouring maxSelections. Unavailable options are ignored —
 * the UI also disables them, this keeps a stale click from mutating state.
 */
export function toggleOption(state: SelectionState, group: CustomizationGroup, option: CustomizationOption): SelectionState {
  if (!option.isAvailable) return state;
  const current = state.selectedMap[group.id] || [];
  const next: SelectionState = {
    ...state,
    selectedMap: { ...state.selectedMap },
    invalidDefault: { ...state.invalidDefault },
  };
  delete next.invalidDefault[group.id]; // a deliberate reselection resolves the flag
  if (group.selectionType === 'SINGLE') {
    next.selectedMap[group.id] = [option.id];
    return next;
  }
  if (current.includes(option.id)) {
    next.selectedMap[group.id] = current.filter((id) => id !== option.id);
  } else {
    if (group.maxSelections && group.maxSelections > 0 && current.length >= group.maxSelections) {
      return state; // at cap
    }
    next.selectedMap[group.id] = [...current, option.id];
  }
  return next;
}

export function selectVariant(state: SelectionState, variantId: string | null): SelectionState {
  return { ...state, variantId };
}

/* ------------------------------------------------------------------ gates */

/** A variant list present in details is a REQUIRED choice (backend has no default variant). */
export function isVariantRequired(variants: ProductVariant[] | undefined): boolean {
  return (variants?.length ?? 0) > 0;
}

export function selectedVariant(variants: ProductVariant[] | undefined, variantId: string | null): ProductVariant | undefined {
  return variants?.find((v) => v.id === variantId);
}

/** Localized labels for everything the cashier still owes before confirm. */
export function computeMissingSelections(input: {
  applicableGroups: CustomizationGroup[];
  state: SelectionState;
  variants: ProductVariant[] | undefined;
  variantLabel: string;
  resolveText: (text: LocalizedText) => string;
}): string[] {
  const missing: string[] = [];
  if (isVariantRequired(input.variants) && !input.state.variantId) {
    missing.push(input.variantLabel);
  }
  input.applicableGroups.forEach((grp) => {
    if (input.state.invalidDefault[grp.id]) {
      missing.push(input.resolveText(grp.name)); // retained default is unavailable → reselection required
      return;
    }
    const min = grp.minSelections && grp.minSelections > 0 ? grp.minSelections : grp.isRequired ? 1 : 0;
    if (min <= 0) return;
    const chosen = (input.state.selectedMap[grp.id] || []).length;
    if (chosen < min) missing.push(input.resolveText(grp.name));
  });
  return missing;
}

/* -------------------------------------------------- stale reconciliation */

export interface StaleSelections {
  variantIds: string[];
  /** groupId -> optionIds that vanished from the effective projection. */
  optionIdsByGroup: Record<string, string[]>;
}

export function hasStaleSelections(stale: StaleSelections): boolean {
  return stale.variantIds.length > 0 || Object.keys(stale.optionIdsByGroup).length > 0;
}

/**
 * After a Refresh (re-fetched details), any selection whose id is no longer in
 * the authoritative projection is STALE: it must be dropped from the state and
 * pointed out — never silently kept, never silently re-picked.
 */
export function detectStaleSelections(state: SelectionState, refreshed: {
  variants: ProductVariant[];
  groups: CustomizationGroup[];
}): StaleSelections {
  const stale: StaleSelections = { variantIds: [], optionIdsByGroup: {} };
  if (state.variantId && !refreshed.variants.some((v) => v.id === state.variantId)) {
    stale.variantIds.push(state.variantId);
  }
  Object.keys(state.selectedMap).forEach((groupId) => {
    const group = refreshed.groups.find((g) => g.id === groupId);
    if (!group) {
      const ids = state.selectedMap[groupId];
      if (ids.length) stale.optionIdsByGroup[groupId] = [...ids];
      return;
    }
    const gone = state.selectedMap[groupId].filter((optId) => !group.options.some((o) => o.id === optId));
    if (gone.length) stale.optionIdsByGroup[groupId] = gone;
  });
  return stale;
}

/* ---------------------------------------------------- availability merge */

/**
 * Merge the optionAvailability projection onto customization options: an option
 * is only sellable when BOTH the effective set marks it available AND the
 * availability verdict allows selection. Options with no verdict row fall back
 * to the effective-availability flag only (mirrors the backend projection rule).
 */
export function applyAvailability(
  groups: CustomizationGroup[],
  availability: GroupAvailability[] | undefined,
): CustomizationGroup[] {
  if (!availability || availability.length === 0) return groups;
  return groups.map((grp) => {
    const groupAvail = availability.find((a) => a.groupId === grp.id);
    if (!groupAvail) return grp;
    return {
      ...grp,
      options: grp.options.map((opt) => {
        const v = groupAvail.values.find((x) => x.optionId === opt.id);
        return v ? { ...opt, isAvailable: opt.isAvailable && v.available && v.selectable } : opt;
      }),
    };
  });
}

/* ------------------------------------------------------- price preview */

const PRICE_SCALE = 1000; // backend money is numeric(14,4); thousandths keep sums exact

function toScaled(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * PRICE_SCALE);
}

function fromScaled(value: number): number {
  return value / PRICE_SCALE;
}

/**
 * Advisory unit price preview: base (or the chosen variant's authoritative price,
 * which REPLACES it) plus the summed deltas of VALID selections only. Sums in
 * integer thousandths so 0.1 + 0.2 never becomes 0.30000000000000004. This is a
 * PREVIEW — the backend cart response is the only figure ever kept.
 */
export function computeAdvisoryUnitPrice(product: ProductDetails, state: SelectionState, applicableGroups: CustomizationGroup[]): number {
  const variant = selectedVariant(product.variants, state.variantId);
  let scaled = toScaled(variant ? variant.price : product.basePrice);
  applicableGroups.forEach((grp) => {
    const selectedIds = state.selectedMap[grp.id] || [];
    grp.options.forEach((opt) => {
      if (selectedIds.includes(opt.id) && opt.isAvailable) {
        scaled += toScaled(opt.priceDelta);
      }
    });
  });
  return fromScaled(scaled);
}

export function computeAdvisoryTotal(unitPrice: number, quantity: number): number {
  return fromScaled(toScaled(unitPrice) * Math.max(1, Math.trunc(quantity)));
}

/* ------------------------------------------------------ request payload */

export interface AddItemPayload {
  storeId: string;
  productId: string;
  variantId: string | null;
  quantity: number;
  note: string | null;
  customizations: Array<{ groupId: string; optionId: string; quantity: number }>;
}

/**
 * The EXACT body sent to POST /carts/current/items: ids and quantities only.
 * Invalid-default retentions are never submitted, an absent variant is null
 * (the backend treats it as the product-level default configuration), and the
 * product id must equal the details payload id (checked by the caller BEFORE
 * building — a mismatch here returns null so the flow refuses to guess).
 */
export function buildAddItemPayload(input: {
  storeId: string;
  product: ProductDetails;
  clickedProductId: string;
  state: SelectionState;
  quantity: number;
  note?: string;
  applicableGroups: CustomizationGroup[];
}): AddItemPayload | null {
  if (input.product.id !== input.clickedProductId) return null; // ID-match guard
  const selectedOptions: CustomizationOption[] = [];
  input.applicableGroups.forEach((grp) => {
    grp.options
      .filter((o) => (input.state.selectedMap[grp.id] || []).includes(o.id) && o.isAvailable)
      .forEach((o) => selectedOptions.push(o));
  });
  return {
    storeId: input.storeId,
    productId: input.product.id,
    variantId: input.state.variantId,
    quantity: input.quantity,
    note: input.note && input.note.trim() ? input.note.trim() : null,
    customizations: buildCustomizationPayload(input.applicableGroups, selectedOptions),
  };
}

/* ------------------------------------------------------ error handling */

// Stale-catalog rejections say the thing the cashier picked is gone/unavailable
// NOW (a re-fetch may fix it); both the _CODE_ and human "no longer / not
// available" phrasings are matched, separators included.
const STALE_ERROR_CODES = /STALE|NOT[\s_]*AVAILABLE|NO[\s_]*LONGER|NOT[\s_]*FOUND|REMOVED|GONE|DISCONTINUED/i;
const REQUIRED_ERROR_CODES = /REQUIRED|MISSING/i;

export type AddItemErrorKind = 'stale_catalog' | 'validation' | 'generic';

/**
 * Classify a cart add rejection WITHOUT rewriting it: the backend message is
 * always displayed verbatim; the kind only decides whether the Refresh-catalog
 * affordance is offered alongside it.
 */
export function classifyAddItemError(message: string): AddItemErrorKind {
  if (STALE_ERROR_CODES.test(message)) return 'stale_catalog';
  if (REQUIRED_ERROR_CODES.test(message)) return 'validation';
  return 'generic';
}
