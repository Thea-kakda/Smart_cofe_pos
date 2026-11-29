/**
 * DIRECT regression tests for the POS product-click bug (node:test via `pnpm test`).
 *
 * The live defect: POSWorkspace.handleProductSelect opened the customization
 * modal with the GRID LIST product. The list mapping intentionally carries no
 * customizationGroupIds, so the modal filtered the group list down to ZERO,
 * skipped required-selection validation, and POSTed a customization-less item
 * that the server rejected with HTTP 400 "Required customization is missing".
 *
 * Unlike adapters.test.ts (which only proves the two mappings differ), this
 * file drives the REAL exported handler from POSWorkspace.tsx with captured
 * state setters. Reverting `setCustomizingProduct(res.data.product)` back to
 * `setCustomizingProduct(product)` fails the identity/price/group assertions
 * below — the adapters alone cannot catch that regression.
 *
 * Stack note: the project's frontend convention is plain `node:test` + tsx
 * (no Jest, no jsdom/testing-library), so DOM-level accessible queries are not
 * available; these tests exercise the exported decision points of the actual
 * components instead.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { selectGridProduct, type GridProductSelectionDeps } from '../components/pos/POSWorkspace';
import {
  applicableCustomizationGroups,
  computeMissingRequiredGroups,
  dispatchConfirm,
  flattenSelectedOptions,
  type CustomizationAddParams,
} from '../components/pos/ProductCustomizationModal';
import { toProduct, toProductDetails } from '../lib/api/adapters';
import { buildCustomizationPayload } from '../lib/cart/sugar-selection';
import { ApiError } from '../lib/api/http';
import type { BackendProductDetails, BackendProductSummary } from '../lib/api/backend-types';
import type { CustomizationGroup, CustomizationOption, GroupAvailability, ProductVariant } from '../types/product';
import type { LocalizedText } from '../types/locale';

const STORE = '10000000-0000-0000-0000-000000000001';
const MILK_GROUP = '40000000-0000-0000-0000-000000000001';
const SUGAR_GROUP = '40000000-0000-0000-0000-000000000002';
const EXTRA_GROUP = '40000000-0000-0000-0000-000000000003';
const MILK_OPTION = '50000000-0000-0000-0000-000000000001';
const SUGAR_OPTION = '50000000-0000-0000-0000-000000000003';
const PRODUCT_ID = '30000000-0000-0000-0000-000000000001';

/* ------------------------------------------------------------- fixtures */

/** Catalog LIST row (price 3.50 — the stale, non-authoritative number). */
const listSummary = (): BackendProductSummary => ({
  productId: PRODUCT_ID,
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

/** DETAILS response — store override 8.88 + MILK/SUGAR required + one optional group. */
const detailsPayload = (): BackendProductDetails => ({
  ...listSummary(),
  price: 8.88,
  customizationGroups: [
    {
      groupId: MILK_GROUP,
      code: 'MILK',
      name: 'Milk',
      selectionType: 'SINGLE',
      required: true,
      minimumSelections: 1,
      maximumSelections: 1,
      defaultOptionId: null,
      options: [
        { optionId: MILK_OPTION, code: 'FRESH_MILK', name: 'Fresh Milk', additionalPrice: 0, available: true, isDefault: false },
      ],
    },
    {
      groupId: SUGAR_GROUP,
      code: 'SUGAR',
      name: 'Sugar',
      selectionType: 'SINGLE',
      required: true,
      minimumSelections: 1,
      maximumSelections: 1,
      defaultOptionId: null,
      options: [
        { optionId: SUGAR_OPTION, code: 'NORMAL_SUGAR', name: 'Normal Sugar', additionalPrice: 0, available: true, isDefault: false },
      ],
    },
    {
      groupId: EXTRA_GROUP,
      code: 'EXTRA_SHOTS',
      name: 'Extra Shots',
      selectionType: 'MULTIPLE',
      required: false,
      minimumSelections: 0,
      maximumSelections: 2,
      defaultOptionId: null,
      options: [
        { optionId: '50000000-0000-0000-0000-000000000009', code: 'SHOT', name: 'Extra Shot', additionalPrice: 0.75, available: true, isDefault: false },
      ],
    },
  ],
  // Slice 4B availability block — sellable baseline, no variants in this fixture.
  visible: true,
  orderable: true,
  inStock: true,
  manualState: 'NORMAL',
  reasonCodes: [],
  variants: [],
  optionAvailability: [],
});

const resolve = (t: LocalizedText): string => t['en-US'];

interface Captured {
  fetchCalls: Array<{ storeId: string; productId: string }>;
  modalProduct: unknown;
  modalGroups: CustomizationGroup[];
  modalVariants: ProductVariant[];
  modalAvailability: GroupAvailability[];
  clickedId: string | null;
  addCalls: CustomizationAddParams[];
  errors: string[];
  deps: GridProductSelectionDeps;
}

function captureDeps(fetchDetails: GridProductSelectionDeps['fetchDetails']): Captured {
  const c: Captured = {
    fetchCalls: [],
    modalProduct: undefined,
    modalGroups: [],
    modalVariants: [],
    modalAvailability: [],
    clickedId: null,
    addCalls: [],
    errors: [],
    deps: {
      storeId: STORE,
      fetchDetails: (storeId, productId) => {
        c.fetchCalls.push({ storeId, productId });
        return fetchDetails(storeId, productId);
      },
      setCustomizingProduct: (product) => {
        c.modalProduct = product;
      },
      setSelectedProductGroups: (groups) => {
        c.modalGroups = groups;
      },
      setSelectedProductVariants: (variants) => {
        c.modalVariants = variants;
      },
      setSelectedOptionAvailability: (availability) => {
        c.modalAvailability = availability;
      },
      setClickedProductId: (productId) => {
        c.clickedId = productId;
      },
      addToCart: async (params) => {
        c.addCalls.push(params);
      },
      setCatalogError: (message) => {
        c.errors.push(message);
      },
    },
  };
  return c;
}

const okFetch =
  (bundle: ReturnType<typeof toProductDetails>): GridProductSelectionDeps['fetchDetails'] =>
  async () => ({ data: bundle });

/* ------------------------------------------------- the actual bug location */

describe('selectGridProduct — clicking a grid product drives the modal from product DETAILS', () => {
  test('modal opens with res.data.product (NOT the grid product) and both required groups', async () => {
    const grid = toProduct(listSummary());
    // The grid list item must be customizable yet carry NO group ids — the exact
    // shape that caused the bug when it was handed to the modal.
    assert.equal(grid.customizationGroupIds.length, 0);

    const bundle = toProductDetails(detailsPayload());
    const c = captureDeps(okFetch(bundle));

    await selectGridProduct(grid, c.deps);

    // 1. Details were fetched with the grid product purely as the lookup id.
    assert.deepEqual(c.fetchCalls, [{ storeId: STORE, productId: grid.id }]);
    // 2. The modal received the DETAILS mapping — object identity, not a copy.
    assert.equal(c.modalProduct, bundle.product, 'modal product must be res.data.product itself');
    assert.notEqual(c.modalProduct, grid, 'the grid list product must NEVER reach the modal');
    // 3. That product can actually drive the modal: both required groups resolve.
    const opened = c.modalProduct as ReturnType<typeof toProductDetails>['product'];
    assert.equal(opened.customizationGroupIds.length, 3);
    const applicable = applicableCustomizationGroups(opened, bundle.customizationGroups).filter(
      (g) => g.isRequired,
    );
    assert.deepEqual(
      applicable.map((g) => g.code).sort(),
      ['MILK', 'SUGAR'],
      'MILK and SUGAR groups render from the details product',
    );
    // 4. The full group payload came from the details response (3 groups incl. optional).
    assert.equal(c.modalGroups.length, 3);
    // 5. Nothing was added behind the modal's back and no error was shown.
    assert.equal(c.addCalls.length, 0);
    assert.deepEqual(c.errors, []);
  });

  test('the modal shows the authoritative details price, never the stale list price', async () => {
    const grid = toProduct(listSummary());
    const bundle = toProductDetails(detailsPayload());
    const c = captureDeps(okFetch(bundle));

    await selectGridProduct(grid, c.deps);

    const opened = c.modalProduct as ReturnType<typeof toProductDetails>['product'];
    assert.equal(grid.basePrice, 3.5, 'the grid row carries the list price');
    assert.equal(opened.basePrice, 8.88, 'the modal carries the store-override details price');
  });

  test('details with no groups add directly with the details product and never open the modal', async () => {
    const grid = toProduct(listSummary());
    const plain = toProductDetails({ ...detailsPayload(), customizationGroups: [] });
    const c = captureDeps(okFetch(plain));

    await selectGridProduct(grid, c.deps);

    assert.equal(c.modalProduct, undefined, 'no groups -> no customization modal');
    assert.equal(c.addCalls.length, 1);
    assert.equal(c.addCalls[0].product, plain.product, 'direct add uses the authoritative details product');
    assert.deepEqual(c.addCalls[0].selectedOptions, []);
    assert.equal(c.addCalls[0].variantId, null, 'a variant-less direct add submits variantId null');
    assert.deepEqual(c.errors, []);
  });

  test('a failed details fetch keeps the modal closed, adds nothing, and shows a retryable error', async () => {
    const grid = toProduct(listSummary());
    const failing: GridProductSelectionDeps['fetchDetails'] = async () => {
      throw new ApiError(502, 'BACKEND_UNREACHABLE', 'The backend could not be reached.');
    };
    const c = captureDeps(failing);

    await selectGridProduct(grid, c.deps);

    // The POS must NOT open a modal with the incomplete list product and must
    // NOT submit anything without required customization.
    assert.equal(c.modalProduct, undefined);
    assert.equal(c.addCalls.length, 0);
    // An actionable, server-sourced message (never a silent empty fallback).
    assert.deepEqual(c.errors, ['The backend could not be reached.']);

    // A second click retries cleanly: same product now opens the modal.
    const bundle = toProductDetails(detailsPayload());
    c.deps.fetchDetails = okFetch(bundle);
    await selectGridProduct(grid, c.deps);
    assert.equal(c.modalProduct, bundle.product);
  });
});

/* ------------------------------------------ modal required-selection gate */

const bundle = toProductDetails(detailsPayload());
const [milkGroup, sugarGroup, extraGroup] = bundle.customizationGroups;
const milkOption = milkGroup.options[0];
const sugarOption = sugarGroup.options[0];

interface GateState {
  missingRequired: string[];
  isSubmitting: boolean;
}

/** Mirror the modal's own wiring so the gate is tested exactly as it is used. */
function modalHarness(startMap: Record<string, string[]> = {}) {
  const state: { selectedMap: Record<string, string[]>; submitting: boolean } = {
    selectedMap: startMap,
    submitting: false,
  };
  const missing = (): string[] =>
    computeMissingRequiredGroups(bundle.customizationGroups, state.selectedMap, resolve);
  const clickConfirm = (
    add: () => unknown,
    onAccepted: () => void = () => undefined,
    onRejected: () => void = () => undefined,
  ) =>
    dispatchConfirm({
      missingRequired: missing(),
      isSubmitting: state.submitting,
      addToCart: add,
      setSubmitting: (v) => {
        state.submitting = v;
      },
      onAccepted,
      onRejected,
    });
  return { state, missing, clickConfirm };
}

describe('customization modal required-group gating (MILK + SUGAR)', () => {
  test('no selection reports both groups missing and never dispatches an add', async () => {
    const h = modalHarness();
    assert.deepEqual(h.missing().sort(), ['Milk', 'Sugar']);
    let adds = 0;
    let accepted = 0;
    await h.clickConfirm(
      () => {
        adds += 1;
      },
      () => {
        accepted += 1;
      },
    );
    assert.equal(adds, 0, 'confirm with missing required selections must not reach cartApi.addItem');
    assert.equal(accepted, 0, 'the modal must stay open');
  });

  test('MILK selected but SUGAR missing: blocked', async () => {
    const h = modalHarness({ [milkGroup.id]: [milkOption.id] });
    assert.deepEqual(h.missing(), ['Sugar']);
    let adds = 0;
    await h.clickConfirm(() => {
      adds += 1;
    });
    assert.equal(adds, 0);
  });

  test('SUGAR selected but MILK missing: blocked', async () => {
    const h = modalHarness({ [sugarGroup.id]: [sugarOption.id] });
    assert.deepEqual(h.missing(), ['Milk']);
    let adds = 0;
    await h.clickConfirm(() => {
      adds += 1;
    });
    assert.equal(adds, 0);
  });

  test('both required selected (optional group skipped): exactly one add, then close', async () => {
    const h = modalHarness({
      [milkGroup.id]: [milkOption.id],
      [sugarGroup.id]: [sugarOption.id],
    });
    assert.deepEqual(h.missing(), [], 'an unselected OPTIONAL group never blocks the add');

    let adds = 0;
    let accepted = 0;
    await h.clickConfirm(
      () => {
        adds += 1;
        return Promise.resolve(true);
      },
      () => {
        accepted += 1;
      },
    );
    assert.equal(adds, 1);
    assert.equal(accepted, 1, 'a successful add closes the modal (current behavior)');
    assert.equal(h.state.submitting, false, 'the in-flight flag resets after completion');
  });

  test('double-click confirm sends at most ONE request while the first is in flight', async () => {
    const h = modalHarness({
      [milkGroup.id]: [milkOption.id],
      [sugarGroup.id]: [sugarOption.id],
    });
    let resolveAdd: ((ok: boolean) => void) | null = null;
    let adds = 0;
    const first = h.clickConfirm(() => {
      adds += 1;
      return new Promise<boolean>((r) => {
        resolveAdd = r;
      });
    });
    // The modal re-rendered with isSubmitting=true; a second click must be a no-op.
    assert.equal(h.state.submitting, true, 'confirm gate is armed while a request is in flight');
    await h.clickConfirm(() => {
      adds += 1;
    });
    resolveAdd!(true);
    await first;
    assert.equal(adds, 1, 'exactly one cartApi.addItem request for a double-click');
  });

  test('a backend validation rejection keeps the modal open with selections untouched', async () => {
    const h = modalHarness({
      [milkGroup.id]: [milkOption.id],
      [sugarGroup.id]: [sugarOption.id],
    });
    let accepted = 0;
    let rejected = 0;
    await h.clickConfirm(
      () => Promise.resolve(false), // addToCart -> false (server rejected; cartError set)
      () => {
        accepted += 1;
      },
      () => {
        rejected += 1;
      },
    );
    assert.equal(accepted, 0, 'the modal does NOT close on a rejected add');
    assert.equal(rejected, 1, 'the rejection is surfaced (banner with the verbatim backend message)');
    assert.deepEqual(h.state.selectedMap, {
      [milkGroup.id]: [milkOption.id],
      [sugarGroup.id]: [sugarOption.id],
    }, 'existing selections stay visible');
    assert.equal(h.state.submitting, false, 'the cashier can retry immediately');
  });

  test('the submitted payload carries the real MILK and SUGAR option ids for the right product', async () => {
    const selectedMap = {
      [milkGroup.id]: [milkOption.id],
      [sugarGroup.id]: [sugarOption.id],
    };
    const applicable = applicableCustomizationGroups(bundle.product, bundle.customizationGroups);
    const selectedOptions = flattenSelectedOptions(applicable, selectedMap);
    assert.deepEqual(selectedOptions.map((o: CustomizationOption) => o.id).sort(), [MILK_OPTION, SUGAR_OPTION]);

    let payload: ReturnType<typeof buildCustomizationPayload> | null = null;
    const h = modalHarness(selectedMap);
    await h.clickConfirm(() => {
      // Exactly what POSCartContext.addToCart builds for cartApi.addItem.
      payload = buildCustomizationPayload(applicable, selectedOptions);
      return Promise.resolve(true);
    });
    assert.deepEqual(payload, [
      { groupId: MILK_GROUP, optionId: MILK_OPTION, quantity: 1 },
      { groupId: SUGAR_GROUP, optionId: SUGAR_OPTION, quantity: 1 },
    ]);
  });

  test('a grid list product can NEVER satisfy the modal (zero groups = silent bypass)', () => {
    // Proves WHY the revert is a bug: the same filter over the LIST mapping
    // resolves no groups at all, so required validation would vanish and a
    // customization-less item would reach the server.
    const grid = toProduct(listSummary());
    assert.deepEqual(applicableCustomizationGroups(grid, bundle.customizationGroups), []);
    assert.deepEqual(computeMissingRequiredGroups([], {}, resolve), []);
  });
});

/* ------------------------------------ Slice 4B: guards + variant projection flow */

describe('selectGridProduct — Slice 4B guards (ID match, orderability, variants)', () => {
  test('a details id that does not match the clicked id opens nothing and adds nothing', async () => {
    const grid = toProduct(listSummary());
    const mismatched = toProductDetails({
      ...detailsPayload(),
      productId: '99999999-9999-9999-9999-999999999999',
    });
    const c = captureDeps(okFetch(mismatched));

    await selectGridProduct(grid, c.deps);

    assert.equal(c.modalProduct, undefined, 'a raced/stale fetch must NEVER open the modal');
    assert.equal(c.addCalls.length, 0);
    assert.equal(c.errors.length, 1, 'the cashier gets an actionable error and can retry');
  });

  test('orderable=false refuses the sale and surfaces the backend reason codes', async () => {
    const grid = toProduct(listSummary());
    const soldOut = toProductDetails({
      ...detailsPayload(),
      customizationGroups: [], // even a plain product must NOT be added blindly
      orderable: false,
      reasonCodes: ['PRODUCT_OUT_OF_STOCK'],
    });
    const seen: string[] = [];
    const c = captureDeps(okFetch(soldOut));
    c.deps.translate = (key, fallback) => {
      seen.push(key);
      return fallback ?? key;
    };

    await selectGridProduct(grid, c.deps);

    assert.equal(c.modalProduct, undefined);
    assert.equal(c.addCalls.length, 0, 'an unorderable product never reaches the cart');
    assert.equal(c.errors.length, 1);
    assert.ok(c.errors[0].includes('PRODUCT_OUT_OF_STOCK'), `reason carried: ${c.errors[0]}`);
    assert.ok(seen.includes('pos.reason.PRODUCT_OUT_OF_STOCK'), 'reasons map through the frozen namespace');
  });

  test('a variant product with NO groups still opens the modal (never added blindly)', async () => {
    const grid = toProduct(listSummary());
    const withVariants = toProductDetails({
      ...detailsPayload(),
      customizationGroups: [],
      variants: [
        {
          variantId: '60000000-0000-0000-0000-000000000001',
          code: 'LARGE',
          name: 'Large',
          price: 4.75,
          currencyCode: 'USD',
          active: true,
          orderable: true,
          inStock: true,
          reasonCodes: [],
        },
      ],
    });
    const c = captureDeps(okFetch(withVariants));

    await selectGridProduct(grid, c.deps);

    assert.equal(c.addCalls.length, 0, 'zero groups + variants MUST NOT direct-add');
    assert.equal(c.modalProduct, withVariants.product, 'the modal opens on the details product');
    assert.deepEqual(c.modalVariants.map((v) => v.id), ['60000000-0000-0000-0000-000000000001']);
    assert.deepEqual(c.modalVariants[0].price, 4.75, 'variant price projected verbatim');
    assert.equal(c.clickedId, grid.id, 'the clicked id is carried for the modal ID-match guard');
  });

  test('the backend-declared default projection survives the adapter untouched', async () => {
    const defaultOptionId = MILK_OPTION;
    const withDefault = toProductDetails({
      ...detailsPayload(),
      customizationGroups: [
        {
          ...detailsPayload().customizationGroups[0],
          defaultOptionId,
          options: [
            { optionId: MILK_OPTION, code: 'FRESH_MILK', name: 'Fresh Milk', additionalPrice: 0, available: true, isDefault: true },
          ],
        },
        detailsPayload().customizationGroups[1],
        detailsPayload().customizationGroups[2],
      ],
    });
    assert.equal(withDefault.customizationGroups[0].defaultOptionId, defaultOptionId, 'group default projected');
    assert.equal(withDefault.customizationGroups[0].options[0].isDefault, true, 'option flag projected');
    // A group WITHOUT a declared default keeps null + zero flags — never inferred.
    assert.equal(withDefault.customizationGroups[1].defaultOptionId, null);
    assert.equal(withDefault.customizationGroups[1].options[0].isDefault, false);
  });
});
