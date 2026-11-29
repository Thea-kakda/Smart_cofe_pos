/**
 * Toast queue unit tests (§Feature B "no duplicate toasts", visible cap and
 * dismissal). Pure logic only — lib/toast has no React/DOM dependency, so the
 * invariants are proven directly with node:test.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  Toast, ToastKind, MAX_VISIBLE_TOASTS, DEFAULT_DURATION,
  toastDedupeKey, pushToast, removeToast, clearToasts,
} from '../lib/toast';

const mk = (id: string, kind: ToastKind = 'success', message = `msg ${id}`): Toast => ({
  id, kind, message, duration: DEFAULT_DURATION[kind],
});

describe('Toast queue rules', () => {
  test('selectable kinds and per-kind default durations are defined', () => {
    assert.equal(DEFAULT_DURATION.success, 4000);
    assert.ok(DEFAULT_DURATION.error > DEFAULT_DURATION.success, 'errors should outlive successes');
    assert.equal(toastDedupeKey({ kind: 'success', message: '  Saved Now ' }), 'success::saved now');
  });

  test('pushToast appends to the end of the queue', () => {
    const list = [mk('a')];
    const next = pushToast(list, mk('b'));
    assert.deepEqual(next.map((t) => t.id), ['a', 'b']);
    // immutability: the original list is untouched
    assert.equal(list.length, 1);
  });

  test('identical kind + message is never duplicated while visible', () => {
    const list = [mk('a', 'error', 'Payment failed')];
    const again = pushToast(list, mk('z', 'error', 'Payment failed'));
    assert.equal(again, list, 'duplicate must return the same queue');
    assert.equal(again.length, 1);
  });

  test('same message with a different kind is kept (not swallowed by dedupe)', () => {
    const list = [mk('a', 'success', 'Done')];
    const next = pushToast(list, mk('b', 'warning', 'Done'));
    assert.equal(next.length, 2);
  });

  test('queue is capped at MAX_VISIBLE_TOASTS and the oldest is dropped', () => {
    let list: Toast[] = [];
    for (let i = 0; i < MAX_VISIBLE_TOASTS + 3; i++) {
      list = pushToast(list, mk(`id${i}`, 'info', `row ${i}`));
    }
    assert.equal(list.length, MAX_VISIBLE_TOASTS);
    assert.equal(list[0].id, 'id3', 'oldest entries must be evicted first');
    assert.equal(list[list.length - 1].id, `id${MAX_VISIBLE_TOASTS + 2}`);
  });

  test('removeToast drops by id and is a no-op for unknown ids', () => {
    const list = [mk('a'), mk('b')];
    assert.deepEqual(removeToast(list, 'a').map((t) => t.id), ['b']);
    assert.equal(removeToast(list, 'missing'), list, 'unknown id returns same reference');
  });

  test('clearToasts empties the queue', () => {
    assert.deepEqual(clearToasts(), []);
  });
});
