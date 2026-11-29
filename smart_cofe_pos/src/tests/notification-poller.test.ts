/**
 * NotificationPoller unit tests — §15 "Notifications" behaviors, driven by
 * node:test fake timers. Proves the eliminated root causes:
 * one request per interval (no automatic retry doubling), one timer,
 * StrictMode-safe start/stop, backoff during outage, resume on recovery.
 */
import { test, describe, beforeEach, afterEach, mock as nodeMock } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as realSetImmediate } from 'node:timers';

import { NotificationPoller } from '../lib/notifications/notification-poller';
import { ApiError } from '../lib/api/http';

/** Let queued microtasks (awaited fetch promises) settle without touching fake timers. */
const flush = (): Promise<void> =>
  new Promise((resolve) => realSetImmediate(resolve));

interface Harness {
  calls: number[];
  logs: string[];
  poller: NotificationPoller;
  behavior: (n: number) => Promise<void>;
  setBehavior(next: (n: number) => Promise<void>): void;
}

function harness(): Harness {
  const state: Harness = {
    calls: [],
    logs: [],
    poller: null as unknown as NotificationPoller,
    behavior: async () => undefined,
    setBehavior(next) {
      state.behavior = next;
    },
  };
  state.poller = new NotificationPoller({
    fetch: async () => {
      const n = state.calls.length + 1;
      state.calls.push(n);
      await state.behavior(n);
    },
    intervalMs: 1000,
    maxBackoffMs: 8000,
    logger: { warn: (...args: unknown[]) => state.logs.push(args.map(String).join(' ')) },
  });
  return state;
}

describe('NotificationPoller', () => {
  beforeEach(() => {
    nodeMock.timers.enable({ apis: ['setTimeout'] });
  });
  afterEach(() => {
    nodeMock.timers.reset();
  });

  test('start issues exactly one immediate request and one timer', async () => {
    const h = harness();
    h.poller.start();
    await flush();
    assert.equal(h.calls.length, 1);
    // a second start() on the same instance is a no-op (idempotent)
    h.poller.start();
    await flush();
    assert.equal(h.calls.length, 1);
    h.poller.stop();
  });

  test('StrictMode pattern: stop + restart with skipInitialFetch adds no duplicate fetch', async () => {
    const h = harness();
    h.poller.start(); // setup 1
    await flush();
    h.poller.stop(); // cleanup
    h.poller.start({ skipInitialFetch: true }); // setup 2 (remount)
    await flush();
    assert.equal(h.calls.length, 1, 'exactly one mount-time request despite double setup');
    nodeMock.timers.tick(1000); // and still exactly one request per interval
    await flush();
    assert.equal(h.calls.length, 2);
    h.poller.stop();
  });

  test('one request per interval — an outage tick does NOT double-fire a retry', async () => {
    const h = harness();
    h.setBehavior(() => Promise.reject(new ApiError(502, 'BACKEND_UNREACHABLE', 'down')));
    h.poller.start();
    await flush();
    assert.equal(h.calls.length, 1);
    nodeMock.timers.tick(1000); // failed tick already re-armed at 2s backoff: nothing at 1s
    await flush();
    assert.equal(h.calls.length, 1, 'no immediate second request after a failure (the old retry bug)');
    nodeMock.timers.tick(1000); // 2s backoff reached: exactly ONE more request
    await flush();
    assert.equal(h.calls.length, 2);
    nodeMock.timers.tick(1000); // then 4s backoff: quiet again
    await flush();
    assert.equal(h.calls.length, 2);
    h.poller.stop();
  });

  test('backoff grows while down and resets after a successful cycle', async () => {
    const h = harness();
    let down = true;
    h.setBehavior(() => (down ? Promise.reject(new ApiError(0, 'NETWORK_ERROR', 'offline')) : Promise.resolve()));
    h.poller.start();
    await flush(); // t0 immediate: fail #1 -> next delay 2000
    nodeMock.timers.tick(1000);
    await flush(); // still on schedule: no call at 1s
    assert.equal(h.calls.length, 1);
    nodeMock.timers.tick(1000); // 2s reached: fail #2 -> next delay 4000
    await flush();
    assert.equal(h.calls.length, 2);
    nodeMock.timers.tick(2000); // 2s after that: not yet (4s delay)
    await flush();
    assert.equal(h.calls.length, 2);
    nodeMock.timers.tick(2000); // 4s reached: fail #3 -> next delay 8000 (capped by maxBackoff)
    await flush();
    assert.equal(h.calls.length, 3);
    down = false;
    nodeMock.timers.tick(8000); // recovery tick
    await flush();
    assert.equal(h.calls.length, 4);
    // reset to the normal 1s cadence + a single "restored" log line
    nodeMock.timers.tick(1000);
    await flush();
    assert.equal(h.calls.length, 5);
    assert.equal(h.logs.filter((l) => l.includes('backend unreachable')).length, 1, 'outage announced once');
    assert.equal(h.logs.filter((l) => l.includes('feed restored')).length, 1, 'recovery announced once');
    h.poller.stop();
  });

  test('in-flight guard: ticks while a request hangs never stack', async () => {
    const h = harness();
    let release: () => void = () => undefined;
    h.setBehavior(() => new Promise<void>((resolve) => { release = resolve; }));
    h.poller.start();
    await flush();
    nodeMock.timers.tick(1000);
    nodeMock.timers.tick(1000);
    nodeMock.timers.tick(1000);
    await flush();
    assert.equal(h.calls.length, 1, 'overlapping intervals collapse into the single in-flight request');
    release();
    h.poller.stop();
  });

  test('stop() clears the timer — logout/unmount ends polling completely', async () => {
    const h = harness();
    h.poller.start();
    await flush();
    h.poller.stop();
    nodeMock.timers.tick(60_000);
    await flush();
    assert.equal(h.calls.length, 1);
  });

  test('non-outage errors keep the cadence and log once per distinct code (no toast/log flood)', async () => {
    const h = harness();
    h.setBehavior(() => Promise.reject(new ApiError(403, 'STORE_ACCESS_DENIED', 'forbidden')));
    h.poller.start();
    await flush();
    nodeMock.timers.tick(1000);
    await flush();
    nodeMock.timers.tick(1000);
    await flush();
    assert.equal(h.calls.length, 3, 'normal 1s cadence kept');
    assert.equal(h.logs.length, 1, 'the identical 403 is logged once, not per tick');
    h.poller.stop();
  });

  test('refreshNow performs the manual refresh tick', async () => {
    const h = harness();
    h.poller.start();
    await flush();
    h.poller.refreshNow();
    await flush();
    assert.equal(h.calls.length, 2);
    h.poller.stop();
  });
});
