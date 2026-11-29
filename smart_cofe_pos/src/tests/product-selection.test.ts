/**
 * Slice 4B — pure unit tests for the POS selection-state module (node:test).
 * These pin the RULES the user set verbatim: defaults come ONLY from the backend
 * projection; an unavailable declared default is retained as invalid, never
 * silently replaced; no default means unselected; ids/quantities-only requests;
 * float-drift-free advisory previews; stale reconciliation drops, never re-picks.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  applyAvailability,
  buildAddItemPayload,
  classifyAddItemError,
  computeAdvisoryTotal,
  computeAdvisoryUnitPrice,
  computeMissingSelections,
  detectStaleSelections,
  emptySelectionState,
  initSelectionState,
  isVariantRequired,
  selectVariant,
  toggleOption,
} from '../lib/cart/product-selection';
import type { CustomizationGroup, ProductDetails, ProductVariant } from '../types/product';
import type { LocalizedText } from '../types/locale';

const resolve = (t: LocalizedText): string => t['en-US'];
const lt = (s: string): LocalizedText => ({ 'en-US': s });

const GROUP_A = 'g-1';
const GROUP_B = 'g-2';
const OPT_A1 = 'o-a1';
const OPT_A2 = 'o-a2';
const OPT_B1 = 'o-b1';

function group(id: string, over: Partial<CustomizationGroup> = {}): CustomizationGroup {
  return {
    id,
    code: id,
    name: lt(`Group ${id}`),
    selectionType: 'SINGLE',
    isRequired: false,
    options: [
      { id: `${id}-first`, code: 'FIRST', name: lt('First'), priceDelta: 1.5, isAvailable: true },
      { id: `${id}-second`, code: 'SECOND', name: lt('Second'), priceDelta: 0, isAvailable: true },
    ],
    ...over,
  };
}

function productWith(over: Partial<ProductDetails> = {}): ProductDetails {
  return {
    id: 'p-1',
    sku: 'SKU',
    name: lt('Latte'),
    description: lt(''),
    categoryId: 'c-1',
    station: 'BARISTA',
    basePrice: 3.5,
    imageUrl: '',
    isAvailable: true,
    estimatedPrepTimeMinutes: 3,
    customizationGroupIds: [GROUP_A, GROUP_B],
    ...over,
  } as ProductDetails;
}

/* -------------------------------------------------- initialization (user rules) */

describe('initSelectionState — defaults come only from the backend projection', () => {
  const milk: CustomizationGroup = {
    id: GROUP_A,
    code: 'MILK',
    name: lt('Milk'),
    selectionType: 'SINGLE',
    isRequired: true,
    minSelections: 1,
    defaultOptionId: OPT_A2,
    options: [
      { id: OPT_A1, code: 'OAT', name: lt('Oat'), priceDelta: 0.5, isAvailable: true },
      { id: OPT_A2, code: 'WHOLE', name: lt('Whole'), priceDelta: 0, isAvailable: true },
    ],
  };

  test('declared default + available -> preselected', () => {
    const s = initSelectionState([milk]);
    assert.deepEqual(s.selectedMap[GROUP_A], [OPT_A2]);
    assert.deepEqual(s.invalidDefault, {});
  });

  test('declared default but UNAVAILABLE -> retained as invalid, NOT preselected, NOT replaced', () => {
    const unavailable = {
      ...milk,
      options: milk.options.map((o) => (o.id === OPT_A2 ? { ...o, isAvailable: false } : o)),
    };
    const s = initSelectionState([unavailable]);
    assert.deepEqual(s.selectedMap, {}, 'never silently swapped for the other option');
    assert.deepEqual(s.invalidDefault, { [GROUP_A]: OPT_A2 }, 'the default is retained for visible reselection');
  });

  test('required group WITHOUT a declared default -> unselected (no first/cheapest inference)', () => {
    const noDefault = { ...milk, defaultOptionId: null };
    const s = initSelectionState([noDefault]);
    assert.deepEqual(s.selectedMap, {});
    assert.deepEqual(s.invalidDefault, {});
  });

  test('optional group WITHOUT a default -> unselected', () => {
    const s = initSelectionState([group(GROUP_B, { isRequired: false })]);
    assert.deepEqual(s.selectedMap, {});
  });

  test('default pointing at an option OUTSIDE the effective projection -> ignored, nothing inferred', () => {
    const ghost = { ...milk, defaultOptionId: 'deleted-option' };
    const s = initSelectionState([ghost]);
    assert.deepEqual(s.selectedMap, {});
    assert.deepEqual(s.invalidDefault, {});
  });

  test('variantId starts null even when variants exist (backend declares no variant default)', () => {
    const s = initSelectionState([]);
    assert.equal(s.variantId, null);
    assert.equal(isVariantRequired([{ id: 'v1' } as ProductVariant]), true);
    assert.equal(isVariantRequired([]), false);
    assert.equal(isVariantRequired(undefined), false);
  });
});

/* ----------------------------------------------------------- option toggling */

describe('toggleOption — SINGLE/MULTIPLE semantics with availability + caps', () => {
  const multi: CustomizationGroup = {
    id: GROUP_B,
    code: 'EXTRA',
    name: lt('Extras'),
    selectionType: 'MULTIPLE',
    isRequired: false,
    maxSelections: 2,
    options: [
      { id: OPT_B1, code: 'SHOT1', name: lt('Shot 1'), priceDelta: 0.75, isAvailable: true },
      { id: 'o-b2', code: 'SHOT2', name: lt('Shot 2'), priceDelta: 0.75, isAvailable: true },
      { id: 'o-b3', code: 'SHOT3', name: lt('Shot 3'), priceDelta: 0.75, isAvailable: false },
    ],
  };

  test('SINGLE replaces the choice and clears an invalid-default retention', () => {
    const single: CustomizationGroup = { ...multi, selectionType: 'SINGLE' };
    const start = { selectedMap: {}, invalidDefault: { [GROUP_B]: 'gone' }, variantId: null };
    const opt = single.options[0];
    const s = toggleOption(start, single, opt);
    assert.deepEqual(s.selectedMap[GROUP_B], [OPT_B1]);
    assert.deepEqual(s.invalidDefault, {}, 'a deliberate reselection resolves the flag');
    const s2 = toggleOption(s, single, single.options[1]);
    assert.deepEqual(s2.selectedMap[GROUP_B], ['o-b2'], 'replaced, not appended');
  });

  test('MULTIPLE toggles and honours maxSelections', () => {
    let s = toggleOption(emptySelectionState(), multi, multi.options[0]);
    s = toggleOption(s, multi, multi.options[1]);
    assert.deepEqual(s.selectedMap[GROUP_B].sort(), [OPT_B1, 'o-b2']);
    // A THIRD available option exists in a widened group; at maxSelections=2 it is
    // refused (cap blocks ADDING a new id, not removing a selected one).
    const widened: CustomizationGroup = {
      ...multi,
      maxSelections: 2,
      options: [
        ...multi.options,
        { id: 'o-b4', code: 'SHOT4', name: lt('Shot 4'), priceDelta: 0.75, isAvailable: true },
      ],
    };
    const atCap = { selectedMap: { [GROUP_B]: [OPT_B1, 'o-b2'] }, invalidDefault: {}, variantId: null };
    const blocked = toggleOption(atCap, widened, widened.options.find((o) => o.id === 'o-b4')!);
    assert.equal(blocked, atCap, 'maxSelections respected (state unchanged when adding past the cap)');
    // Removing an already-selected option at the cap is still allowed.
    const removed = toggleOption(atCap, multi, multi.options[0]);
    assert.deepEqual(removed.selectedMap[GROUP_B], ['o-b2']);
  });

  test('unavailable options are never selectable (even from a stale click)', () => {
    const s = toggleOption(emptySelectionState(), multi, multi.options[2]);
    assert.deepEqual(s.selectedMap, {});
  });

  test('removal works by toggling a selected MULTIIPLE option off', () => {
    const start = { selectedMap: { [GROUP_B]: [OPT_B1, 'o-b2'] }, invalidDefault: {}, variantId: null };
    const s = toggleOption(start, multi, multi.options[1]);
    assert.deepEqual(s.selectedMap[GROUP_B], [OPT_B1]);
  });
});

/* --------------------------------------------------------- missing gate */

describe('computeMissingSelections — variant + groups + invalid defaults', () => {
  const required: CustomizationGroup = {
    id: GROUP_A,
    code: 'MILK',
    name: lt('Milk'),
    selectionType: 'SINGLE',
    isRequired: true,
    options: [{ id: OPT_A1, code: 'OAT', name: lt('Oat'), priceDelta: 0, isAvailable: true }],
  };
  const variants: ProductVariant[] = [
    { id: 'v1', code: 'M', name: lt('M'), price: 3, currencyCode: 'USD', active: true, orderable: true, inStock: true, reasonCodes: [] },
  ];

  test('unselected variant + unselected required group both reported', () => {
    const missing = computeMissingSelections({
      applicableGroups: [required],
      state: emptySelectionState(),
      variants,
      variantLabel: 'Size',
      resolveText: resolve,
    });
    assert.deepEqual(missing, ['Size', 'Milk']);
  });

  test('a retained invalid default blocks confirm even though a selection exists', () => {
    const missing = computeMissingSelections({
      applicableGroups: [required],
      state: { selectedMap: { [GROUP_A]: [OPT_A1] }, invalidDefault: { [GROUP_A]: 'other' }, variantId: 'v1' },
      variants,
      variantLabel: 'Size',
      resolveText: resolve,
    });
    assert.deepEqual(missing, ['Milk'], 'the invalid default forces reselection');
  });

  test('optional group without a selection never blocks', () => {
    const missing = computeMissingSelections({
      applicableGroups: [group(GROUP_B, { isRequired: false })],
      state: emptySelectionState(),
      variants: [],
      variantLabel: 'Size',
      resolveText: resolve,
    });
    assert.deepEqual(missing, []);
  });
});

/* ---------------------------------------------------- availability merge */

describe('applyAvailability — verdict merged onto options, never invented', () => {
  const groups = [
    {
      id: GROUP_A,
      code: 'MILK',
      name: lt('Milk'),
      selectionType: 'SINGLE' as const,
      isRequired: true,
      options: [
        { id: OPT_A1, code: 'OAT', name: lt('Oat'), priceDelta: 0, isAvailable: true },
        { id: OPT_A2, code: 'WHOLE', name: lt('Whole'), priceDelta: 0, isAvailable: true },
      ],
    },
  ];

  test('available=false verdict flips isAvailable; no verdict row keeps the effective flag', () => {
    const merged = applyAvailability(groups, [
      {
        groupId: GROUP_A,
        atLeastOneValidSelection: true,
        values: [{ optionId: OPT_A1, selectable: false, available: false, reasonCodes: ['OPTION_OUT_OF_STOCK'] }],
      },
    ]);
    assert.equal(merged[0].options[0].isAvailable, false);
    assert.equal(merged[0].options[1].isAvailable, true, 'no verdict row -> unchanged');
  });

  test('selectable=false also disables (both flags must allow)', () => {
    const merged = applyAvailability(groups, [
      { groupId: GROUP_A, atLeastOneValidSelection: false, values: [{ optionId: OPT_A2, selectable: false, available: true, reasonCodes: [] }] },
    ]);
    assert.equal(merged[0].options[1].isAvailable, false);
  });

  test('undefined availability is a no-op (old payloads without the block)', () => {
    assert.equal(applyAvailability(groups, undefined), groups);
  });
});

/* ------------------------------------------------------- price preview */

describe('advisory price preview — safe decimal, variant replaces base', () => {
  const groups: CustomizationGroup[] = [
    {
      id: GROUP_A,
      code: 'EXTRA',
      name: lt('Extras'),
      selectionType: 'MULTIPLE',
      isRequired: false,
      options: [
        { id: OPT_A1, code: 'A', name: lt('A'), priceDelta: 0.1, isAvailable: true },
        { id: OPT_A2, code: 'B', name: lt('B'), priceDelta: 0.2, isAvailable: true },
      ],
    },
  ];

  test('0.1 + 0.2 deltas on 3.5 never drift (exactly 3.8)', () => {
    const p = productWith();
    const s = { selectedMap: { [GROUP_A]: [OPT_A1, OPT_A2] }, invalidDefault: {}, variantId: null };
    assert.equal(computeAdvisoryUnitPrice(p, s, groups), 3.8);
    assert.equal(computeAdvisoryTotal(3.8, 3), 11.4);
  });

  test('variant price REPLACES the base price, never adds to it', () => {
    const variant = { id: 'v1', code: 'L', name: lt('L'), price: 4.75, currencyCode: 'USD', active: true, orderable: true, inStock: true, reasonCodes: [] };
    const p = productWith({ variants: [variant] });
    const s = { selectedMap: {}, invalidDefault: {}, variantId: 'v1' };
    assert.equal(computeAdvisoryUnitPrice(p, s, groups), 4.75);
    assert.equal(computeAdvisoryTotal(4.75, 2), 9.5);
  });

  test('invalid/unavailable selections never leak into the preview', () => {
    const p = productWith();
    const s = { selectedMap: { [GROUP_A]: [OPT_A1] }, invalidDefault: {}, variantId: null };
    const disabled = groups.map((g) => ({ ...g, options: g.options.map((o) => ({ ...o, isAvailable: o.id !== OPT_A1 })) }));
    assert.equal(computeAdvisoryUnitPrice(p, s, disabled), 3.5);
  });
});

/* ------------------------------------------------------ request contract */

describe('buildAddItemPayload — ids and quantities ONLY, backend authoritative', () => {
  const groups: CustomizationGroup[] = [
    {
      id: GROUP_A,
      code: 'MILK',
      name: lt('Milk'),
      selectionType: 'SINGLE',
      isRequired: true,
      options: [
        { id: OPT_A1, code: 'OAT', name: lt('Oat'), priceDelta: 0.5, isAvailable: true },
        { id: OPT_A2, code: 'WHOLE', name: lt('Whole'), priceDelta: 0, isAvailable: false, isDefault: true },
      ],
      defaultOptionId: OPT_A2,
    },
  ];

  test('payload carries storeId/productId/variantId/quantity/note/customization ids — no names or prices', () => {
    const p = productWith();
    const s = { selectedMap: { [GROUP_A]: [OPT_A1] }, invalidDefault: {}, variantId: 'v-9' };
    const payload = buildAddItemPayload({
      storeId: 'store-1',
      product: p,
      clickedProductId: 'p-1',
      state: s,
      quantity: 2,
      note: '  extra hot  ',
      applicableGroups: groups,
    });
    assert.deepEqual(payload, {
      storeId: 'store-1',
      productId: 'p-1',
      variantId: 'v-9',
      quantity: 2,
      note: 'extra hot',
      customizations: [{ groupId: GROUP_A, optionId: OPT_A1, quantity: 1 }],
    });
    assert.equal(Object.keys(payload!).sort().join(','), 'customizations,note,productId,quantity,storeId,variantId');
  });

  test('an unavailable selected id is NEVER submitted', () => {
    const p = productWith();
    const s = { selectedMap: { [GROUP_A]: [OPT_A2] }, invalidDefault: { [GROUP_A]: OPT_A2 }, variantId: null };
    const payload = buildAddItemPayload({
      storeId: 'store-1',
      product: p,
      clickedProductId: 'p-1',
      state: s,
      quantity: 1,
      applicableGroups: groups,
    });
    assert.deepEqual(payload!.customizations, []);
    assert.equal(payload!.variantId, null);
  });

  test('ID mismatch between details and clicked item -> null (refuse, never guess)', () => {
    const p = productWith();
    const payload = buildAddItemPayload({
      storeId: 'store-1',
      product: p,
      clickedProductId: 'SOME-OTHER-ID',
      state: emptySelectionState(),
      quantity: 1,
      applicableGroups: groups,
    });
    assert.equal(payload, null);
  });

  test('blank note normalises to null (no empty strings on the wire)', () => {
    const payload = buildAddItemPayload({
      storeId: 's',
      product: productWith(),
      clickedProductId: 'p-1',
      state: emptySelectionState(),
      quantity: 1,
      note: '   ',
      applicableGroups: [],
    });
    assert.equal(payload!.note, null);
  });
});

/* --------------------------------------------------- stale reconciliation */

describe('detectStaleSelections — refresh drops, never re-picks', () => {
  const refreshedGroups: CustomizationGroup[] = [
    {
      id: GROUP_A,
      code: 'MILK',
      name: lt('Milk'),
      selectionType: 'SINGLE',
      isRequired: false,
      options: [{ id: OPT_A1, code: 'OAT', name: lt('Oat'), priceDelta: 0, isAvailable: true }],
    },
  ];

  test('a vanished variant and a vanished option are both reported', () => {
    const s = { selectedMap: { [GROUP_A]: [OPT_A1, 'removed-option'] }, invalidDefault: {}, variantId: 'gone-variant' };
    const stale = detectStaleSelections(s, { variants: [], groups: refreshedGroups });
    assert.deepEqual(stale.variantIds, ['gone-variant']);
    assert.deepEqual(stale.optionIdsByGroup[GROUP_A], ['removed-option']);
  });

  test('a fully disappeared group reports all its selected ids', () => {
    const s = { selectedMap: { [GROUP_B]: ['x'] }, invalidDefault: {}, variantId: null };
    const stale = detectStaleSelections(s, { variants: [], groups: refreshedGroups });
    assert.deepEqual(stale.optionIdsByGroup[GROUP_B], ['x']);
  });

  test('in-sync selections report nothing stale', () => {
    const s = { selectedMap: { [GROUP_A]: [OPT_A1] }, invalidDefault: {}, variantId: null };
    const stale = detectStaleSelections(s, {
      variants: [{ id: 'v1' } as ProductVariant],
      groups: refreshedGroups,
    });
    assert.equal(stale.variantIds.length, 0);
    assert.equal(Object.keys(stale.optionIdsByGroup).length, 0);
  });
});

/* ------------------------------------------------------- error classification */

describe('classifyAddItemError — verbatim message, kind only drives Refresh affordance', () => {
  test('stale-catalog shaped rejections map to stale_catalog', () => {
    assert.equal(classifyAddItemError('Variant is no longer available'), 'stale_catalog');
    assert.equal(classifyAddItemError('CUSTOMIZATION_OPTION_NOT_FOUND'), 'stale_catalog');
  });
  test('requirement rejections map to validation', () => {
    assert.equal(classifyAddItemError('Required customization is missing'), 'validation');
  });
  test('anything else is generic (message itself is still shown verbatim by the UI)', () => {
    assert.equal(classifyAddItemError('Cart is not active'), 'generic');
  });
});

/* ---------------------------------------------------------- variant select */

describe('selectVariant', () => {
  test('sets and replaces the chosen variant', () => {
    let s = selectVariant(emptySelectionState(), 'v1');
    assert.equal(s.variantId, 'v1');
    s = selectVariant(s, 'v2');
    assert.equal(s.variantId, 'v2');
  });
});
