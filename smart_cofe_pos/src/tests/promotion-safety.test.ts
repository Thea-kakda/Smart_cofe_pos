/**
 * Phase B2 Part 1 — pure guard: no internal engineering text may reach the
 * rendered POS cart. The retired BackendGapError message (and any unexpected
 * backend/framework error) must map to a localized key, never to raw text.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { en } from '../lib/i18n/dictionaries/en';
import { km } from '../lib/i18n/dictionaries/km';
import { vi } from '../lib/i18n/dictionaries/vi';
import { id } from '../lib/i18n/dictionaries/id';
import { containsInternalDetail, promotionErrorKey, PROMOTION_UI } from '../lib/cart/promotion-ui';

const dicts = { en, km, vi, id } as const;
type Lang = keyof typeof dicts;

const FORBIDDEN_RENDERED = [
  'BACKEND API GAP',
  '/api/',
  'Exception',
  'Caused by',
  'com.smartcoffee',
  'constraint',
  'SQL',
  'psql',
  ' at ',
];

describe('POS promotion UI safety', () => {
  test('the legacy BackendGapError text maps to the localized unavailable key', () => {
    const legacy = new Error(
      'BACKEND API GAP: cart promotion application at POS (code "WELCOME10" cannot be validated server-side)',
    );
    assert.equal(promotionErrorKey(legacy), PROMOTION_UI.unavailable);
  });

  test('an unexpected internal failure is discarded, not rendered', () => {
    const internal = new Error(
      'org.springframework.dao.DataIntegrityViolationException: duplicate key value violates unique constraint "ux_redemption_order" at com.smartcoffee.modules.promotion',
    );
    assert.equal(containsInternalDetail(internal.message), true);
    assert.equal(promotionErrorKey(internal), PROMOTION_UI.unavailable);
  });

  test('a non-Error rejection also maps to the safe key', () => {
    assert.equal(promotionErrorKey('HTTP 500 POST /api/v1/orders'), PROMOTION_UI.unavailable);
    assert.equal(promotionErrorKey(undefined), PROMOTION_UI.unavailable);
  });

  test('the rendered string in every locale is non-empty and leaks no internal detail', () => {
    for (const lang of Object.keys(dicts) as Lang[]) {
      const rendered = dicts[lang][PROMOTION_UI.unavailable];
      assert.ok(rendered && rendered.trim().length > 0, `${lang} must translate the unavailable note`);
      assert.equal(containsInternalDetail(rendered), false, `${lang} rendered internal detail`);
      for (const forbidden of FORBIDDEN_RENDERED) {
        assert.equal(
          rendered.toLowerCase().includes(forbidden.toLowerCase()),
          false,
          `${lang} text must not contain "${forbidden}"`,
        );
      }
    }
  });

  test('locale parity: en, km, vi and id all define the key and are translated', () => {
    const values = (Object.keys(dicts) as Lang[]).map((lang) => dicts[lang][PROMOTION_UI.unavailable]);
    values.forEach((value) => assert.ok(value));
    assert.notEqual(dicts.vi[PROMOTION_UI.unavailable], dicts.en[PROMOTION_UI.unavailable]);
    assert.notEqual(dicts.id[PROMOTION_UI.unavailable], dicts.en[PROMOTION_UI.unavailable]);
    // Khmer must render in Khmer script (U+1780..U+17FF).
    assert.match(dicts.km[PROMOTION_UI.unavailable], /[\u1780-\u17FF]/);
  });
});
