import type { CustomizationGroup, CustomizationOption } from '../../types/product';

/**
 * Sugar is modelled on the backend as an ordinary discrete customization group —
 * NOT a numeric percentage. The V003 catalog migration seeds a single group with
 * code 'SUGAR' (selection_type SINGLE) whose options are real rows keyed by
 * option_id UUID (e.g. NORMAL_SUGAR, LESS_SUGAR). There is no sugar_percent
 * column anywhere in the cart/order schema. This module is the single source of
 * truth for that contract so the UI never fabricates a level or a percentage.
 */
export const SUGAR_GROUP_CODE = 'SUGAR';

/** Route a customization group to the dedicated sugar control only when the
 * backend group code is exactly 'SUGAR'. No id/name sniffing. */
export function isSugarGroup(group: CustomizationGroup): boolean {
  return group.code === SUGAR_GROUP_CODE;
}

/** Backend-provided sugar options, restricted to currently available rows.
 * Display order is preserved exactly as the server returns it; nothing is
 * invented, defaulted, or re-ordered here. */
export function visibleSugarOptions(group: CustomizationGroup): CustomizationOption[] {
  return group.options.filter((option) => option.isAvailable);
}

/** A single customization line in the AddCartItemRequest. Only real UUIDs. */
export interface CustomizationPayloadItem {
  groupId: string;
  optionId: string;
  quantity: number;
}

/**
 * Build the `customizations` array sent to POST /api/v1/carts/current/items from
 * the options the cashier selected. Each entry references the authoritative
 * backend UUIDs; an option that does not belong to one of the product's groups
 * is dropped (defensive — never submit a fabricated id). Extracted verbatim from
 * the previous inline POSCartContext logic so it can be unit-tested and reused.
 */
export function buildCustomizationPayload(
  groups: CustomizationGroup[],
  selectedOptions: CustomizationOption[],
): CustomizationPayloadItem[] {
  return groups.flatMap((group) =>
    selectedOptions
      .filter((option) => group.options.some((o) => o.id === option.id))
      .map((option) => ({ groupId: group.id, optionId: option.id, quantity: 1 })),
  );
}
