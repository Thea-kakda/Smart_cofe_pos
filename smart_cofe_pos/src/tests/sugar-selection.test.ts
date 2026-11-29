/**
 * Unit tests for the discrete sugar-selection contract (node:test via `pnpm test`).
 *
 * These guard the decision made in the SugarManagementBox rewrite: sugar is an
 * ordinary backend customization group keyed by real option_id UUIDs, NOT a
 * fabricated 0–150% percentage slider. The pure helpers are the single source of
 * truth the UI and the cart request both rely on, so verifying them here proves:
 *   - routing to the sugar control is driven ONLY by the backend group code.
 *   - only available, backend-provided options are surfaced (order preserved).
 *   - the AddCartItemRequest customizations array carries real UUIDs and never
 *     leaks a numeric percentage / invented id / unsupported field.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildCustomizationPayload,
  isSugarGroup,
  visibleSugarOptions,
} from '../lib/cart/sugar-selection';
import type { CustomizationGroup, CustomizationOption } from '../types/product';

/** Real-shaped backend option: UUID id, stable code, localized name, price delta. */
const option = (over: Partial<CustomizationOption> = {}): CustomizationOption => ({
  id: '50000000-0000-0000-0000-000000000003',
  code: 'NORMAL_SUGAR',
  name: { 'en-US': 'Normal Sugar' },
  priceDelta: 0,
  isDefault: false,
  isAvailable: true,
  ...over,
});

const sugarGroup = (over: Partial<CustomizationGroup> = {}): CustomizationGroup => ({
  id: '40000000-0000-0000-0000-000000000002',
  code: 'SUGAR',
  name: { 'en-US': 'Sugar' },
  selectionType: 'SINGLE',
  isRequired: true,
  minSelections: 1,
  maxSelections: 1,
  options: [
    option(),
    option({
      id: '50000000-0000-0000-0000-000000000004',
      code: 'LESS_SUGAR',
      name: { 'en-US': 'Less Sugar' },
    }),
  ],
  ...over,
});

describe('isSugarGroup', () => {
  test('matches only the exact backend group code "SUGAR"', () => {
    assert.equal(isSugarGroup(sugarGroup()), true);
  });

  test('does NOT sniff by id or name — a differently-coded group is generic', () => {
    // The old fabricated control matched code 'SWEETNESS' / id 'grp-sweetness'.
    // Routing must now depend solely on the authoritative code.
    assert.equal(isSugarGroup(sugarGroup({ code: 'SWEETNESS' })), false);
    assert.equal(isSugarGroup(sugarGroup({ code: 'MILK', id: 'grp-sweetness' })), false);
    assert.equal(isSugarGroup(sugarGroup({ code: 'EXTRA_SHOTS' })), false);
  });
});

describe('visibleSugarOptions', () => {
  test('keeps available backend options in server order', () => {
    const opts = visibleSugarOptions(sugarGroup());
    assert.deepEqual(opts.map((o) => o.code), ['NORMAL_SUGAR', 'LESS_SUGAR']);
  });

  test('drops sold-out / unavailable options without inventing replacements', () => {
    const group = sugarGroup({
      options: [option(), option({ id: 'x', code: 'LESS_SUGAR', isAvailable: false })],
    });
    const opts = visibleSugarOptions(group);
    assert.equal(opts.length, 1);
    assert.equal(opts[0].code, 'NORMAL_SUGAR');
  });

  test('returns an empty list when nothing is available (no fabricated default)', () => {
    const group = sugarGroup({ options: [option({ isAvailable: false })] });
    assert.deepEqual(visibleSugarOptions(group), []);
  });
});

describe('buildCustomizationPayload (AddCartItemRequest.customizations)', () => {
  test('submits the real selected UUIDs for NORMAL_SUGAR and LESS_SUGAR', () => {
    const group = sugarGroup();
    const [normal, less] = group.options;

    assert.deepEqual(buildCustomizationPayload([group], [normal]), [
      { groupId: group.id, optionId: normal.id, quantity: 1 },
    ]);
    assert.deepEqual(buildCustomizationPayload([group], [less]), [
      { groupId: group.id, optionId: less.id, quantity: 1 },
    ]);
  });

  test('no selection produces an empty payload (required validation stays server-side)', () => {
    const group = sugarGroup();
    assert.deepEqual(buildCustomizationPayload([group], []), []);
  });

  test('drops options that do not belong to the product groups — never fabricates ids', () => {
    const group = sugarGroup();
    const stranger = option({ id: 'deadbeef-0000-0000-0000-000000000000', code: 'HACKED' });
    assert.deepEqual(buildCustomizationPayload([group], [stranger]), []);
  });

  test('handles generic (non-sugar) groups too — no regression for multi-group products', () => {
    const milk = sugarGroup({
      id: '40000000-0000-0000-0000-000000000009',
      code: 'MILK',
      options: [option({ id: 'opt-oat', code: 'OAT_MILK', priceDelta: 0.75 })],
    });
    const sugar = sugarGroup();
    const payload = buildCustomizationPayload([sugar, milk], [sugar.options[0], milk.options[0]]);
    // Each line references its own group's real id + the option's real id.
    assert.deepEqual(payload, [
      { groupId: sugar.id, optionId: sugar.options[0].id, quantity: 1 },
      { groupId: milk.id, optionId: milk.options[0].id, quantity: 1 },
    ]);
  });

  test('payload carries ONLY groupId/optionId/quantity — no percentage/level/kcal leak', () => {
    const group = sugarGroup();
    const [line] = buildCustomizationPayload([group], [group.options[0]]);
    assert.deepEqual(Object.keys(line).sort(), ['groupId', 'optionId', 'quantity']);
    // Guard against a numeric sugar model creeping back into the request shape.
    assert.equal('percent' in line, false);
    assert.equal('level' in line, false);
    assert.equal('sweetness' in line, false);
  });
});
