/**
 * Slice 4B §14 — localization contract for the new POS variant/customization
 * namespace. Plain node:test (no framework), importing the REAL dictionaries so
 * a future missing or empty translation fails the gate, not a hand-copied list.
 *
 * Guarantees pinned here:
 *   1. Every pos.custom.* / pos.reason.* key exists in ALL FOUR dictionaries
 *      (en, km, vi, id) — exact parity, no locale may fall back to English for
 *      the Slice 4B keys.
 *   2. No Slice 4B translation is empty/whitespace.
 *   3. Vietnamese and Indonesian are genuinely translated (their new values are
 *      NOT byte-identical to the English ones — catching copy-paste placeholders).
 *   4. Khmer values render in Khmer (BOS) script and contain NO unexpected
 *      foreign script in the same string — the corruption class we hit in
 *      Slice 4A (Arabic/Devanagari/Thai codepoints and mis-joined Khmer).
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { en } from '../lib/i18n/dictionaries/en';
import { km } from '../lib/i18n/dictionaries/km';
import { vi } from '../lib/i18n/dictionaries/vi';
import { id } from '../lib/i18n/dictionaries/id';

const NAMESPACES = ['pos.custom.', 'pos.reason.'];
const sliceKeys = (dict: Record<string, string>): string[] =>
  Object.keys(dict).filter((k) => NAMESPACES.some((ns) => k.startsWith(ns)));

const dicts = { en, km, vi, id } as const;
type Lang = keyof typeof dicts;

/** Unicode script ranges that must NEVER appear inside a Khmer catalog string. */
const FOREIGN_SCRIPTS: Array<[string, RegExp]> = [
  ['Arabic', /[\u0600-\u06FF\u0750-\u077F]/],
  ['Devanagari', /[\u0900-\u097F]/],
  ['Thai', /[\u0E00-\u0E7F]/],
  ['CJK', /[\u3400-\u9FFF\uF900-\uFAFF]/],
  ['Hebrew', /[\u0590-\u05FF]/],
  ['Georgian', /[\u10A0-\u10FF]/],
  ['Armenian', /[\u0530-\u058F]/],
];
const KHMER = /[\u1780-\u17FF]/;

describe('Slice 4B localization — exact four-locale parity', () => {
  test('the Slice 4B namespace is populated (guards against a wholesale miss)', () => {
    const keys = sliceKeys(en);
    assert.ok(keys.length >= 40, `expected the full 4B key set, found ${keys.length}`);
    assert.ok(keys.includes('pos.custom.variantSection'));
    assert.ok(keys.includes('pos.reason.PRODUCT_OUT_OF_STOCK'));
  });

  test('en, km, vi and id carry the IDENTICAL Slice 4B key set (no extra, none missing)', () => {
    const enKeys = [...sliceKeys(en)].sort();
    (Object.keys(dicts) as Lang[]).forEach((lang) => {
      if (lang === 'en') return;
      const other = [...sliceKeys(dicts[lang])].sort();
      assert.deepEqual(other, enKeys, `${lang} Slice 4B key set diverges from en`);
    });
  });

  test('no empty/whitespace translation for any Slice 4B key in any locale', () => {
    (Object.keys(dicts) as Lang[]).forEach((lang) => {
      sliceKeys(dicts[lang]).forEach((key) => {
        const value = dicts[lang][key];
        assert.ok(typeof value === 'string' && value.trim().length > 0, `${lang}.${key} is empty`);
      });
    });
  });

  test('Vietnamese and Indonesian do not fall back to the English strings', () => {
    // Every Slice 4B value differs from English EXCEPT codes that are legitimately
    // identical short borrowings; assert that the OVERWHELMING majority differ so a
    // copy-paste stub cannot pass, and that the specific high-visibility keys differ.
    (['vi', 'id'] as Lang[]).forEach((lang) => {
      const keys = sliceKeys(en);
      const differ = keys.filter((k) => dicts[lang][k] !== en[k]);
      assert.ok(
        differ.length / keys.length >= 0.9,
        `${lang}: only ${differ.length}/${keys.length} values translated — looks like an English stub`,
      );
      for (const probe of ['pos.custom.required', 'pos.custom.optional', 'pos.custom.adding', 'pos.reason.PRODUCT_OUT_OF_STOCK']) {
        assert.notEqual(dicts[lang][probe], en[probe], `${lang}.${probe} must not equal English`);
      }
    });
  });
});

describe('Slice 4B localization — Khmer unexpected-script corruption scan', () => {
  test('every Khmer Slice 4B value uses Khmer script and no foreign script', () => {
    sliceKeys(km).forEach((key) => {
      const value = km[key];
      for (const [name, re] of FOREIGN_SCRIPTS) {
        assert.equal(
          re.test(value),
          false,
          `km.${key} contains unexpected ${name} script: "${value}"`,
        );
      }
      // A Khmer catalog label must actually be Khmer (rejects accidental English/Latin
      // values that would otherwise slip through the foreign-script scan).
      assert.ok(KHMER.test(value), `km.${key} has no Khmer characters: "${value}"`);
    });
  });
});
