/**
 * http.ts client tests (§15 "API client") using node:test + a stubbed fetch.
 * Proves: one retry for safe reads only, single-flight refresh, 401-replay,
 * and the outage-vs-invalid-credentials separation introduced in this fix.
 */
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  ApiError,
  apiRequest,
  authLogin,
  refreshSession,
  setAccessToken,
  setUnauthenticatedHandler,
} from '../lib/api/http';

interface Call {
  url: string;
  init: { method?: string; headers?: Record<string, string> } | undefined;
}

const savedFetch = globalThis.fetch;

function stubFetch(handler: (call: Call) => Promise<Response>): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: unknown, init?: unknown) => {
    const call: Call = { url: String(input), init: init as Call['init'] };
    calls.push(call);
    return handler(call);
  }) as typeof globalThis.fetch;
  return calls;
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const ok = (data: unknown) => json(200, { success: true, data, requestId: 'r1' });

describe('http client', () => {
  beforeEach(() => {
    setAccessToken('memory-only-token');
    setUnauthenticatedHandler(null);
  });
  afterEach(() => {
    globalThis.fetch = savedFetch;
    setAccessToken(null);
  });

  test('successful request unwraps the envelope', async () => {
    const calls = stubFetch(() => Promise.resolve(ok({ hello: 'world' })));
    const data = await apiRequest<{ hello: string }>('/api/v1/ping');
    assert.deepEqual(data, { hello: 'world' });
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/api\/v1\/ping$/);
    assert.equal(calls[0].init?.headers?.Authorization, 'Bearer memory-only-token');
  });

  test('a failed GET retries exactly once, then reports a network error', async () => {
    const calls = stubFetch(() => Promise.reject(new TypeError('fetch failed')));
    await assert.rejects(
      () => apiRequest('/api/v1/notifications'),
      (err: unknown) => err instanceof ApiError && err.status === 0 && err.code === 'NETWORK_ERROR',
    );
    assert.equal(calls.length, 2, 'original + exactly one retry');
  });

  test('retry:false makes even a GET fire only once (polling contract)', async () => {
    const calls = stubFetch(() => Promise.reject(new TypeError('fetch failed')));
    await assert.rejects(() => apiRequest('/api/v1/notifications', { retry: false }));
    assert.equal(calls.length, 1);
  });

  test('a failed POST is never silently retried', async () => {
    const calls = stubFetch(() => Promise.reject(new TypeError('fetch failed')));
    await assert.rejects(() => apiRequest('/api/v1/orders', { method: 'POST', body: {} }));
    assert.equal(calls.length, 1);
  });

  test('401 triggers one refresh, then replays the original request with the new token', async () => {
    let refreshed = false;
    stubFetch(async (call) => {
      if (call.url.includes('/auth/refresh')) {
        refreshed = true;
        setAccessToken('fresh-token');
        return ok({ userId: 'u1', fullName: 'N', email: 'e', preferredLanguage: 'en', accessToken: 'fresh-token' });
      }
      if (call.init?.headers?.Authorization === 'Bearer fresh-token') return ok({ data: 'replayed' });
      return json(401, { success: false, error: { code: 'TOKEN_EXPIRED', message: 'expired' } });
    });
    const data = await apiRequest<{ data: string }>('/api/v1/users/me');
    assert.equal(refreshed, true);
    assert.deepEqual(data, { data: 'replayed' });
  });

  test('concurrent 401s share ONE refresh request (single-flight)', async () => {
    let refreshCount = 0;
    stubFetch(async (call) => {
      if (call.url.includes('/auth/refresh')) {
        refreshCount += 1;
        await new Promise((r) => setTimeout(r, 5));
        setAccessToken('fresh-token');
        return ok({ userId: 'u1', fullName: 'N', email: 'e', preferredLanguage: 'en', accessToken: 'fresh-token' });
      }
      const authed = call.init?.headers?.Authorization === 'Bearer fresh-token';
      return authed ? ok('x') : json(401, { success: false, error: { code: 'TOKEN_EXPIRED', message: 'e' } });
    });
    await Promise.all([apiRequest('/api/v1/a'), apiRequest('/api/v1/b')]);
    assert.equal(refreshCount, 1, 'both callers awaited the same in-flight refresh');
  });

  test('refresh network failure surfaces as connectivity loss, NOT as logout', async () => {
    let loggedOut = false;
    setUnauthenticatedHandler(() => {
      loggedOut = true;
    });
    stubFetch(async (call) => {
      if (call.url.includes('/auth/refresh')) throw new TypeError('fetch failed');
      return json(401, { success: false, error: { code: 'TOKEN_EXPIRED', message: 'e' } });
    });
    await assert.rejects(
      () => apiRequest('/api/v1/users/me'),
      (err: unknown) => err instanceof ApiError && err.status === 0,
    );
    assert.equal(loggedOut, false, 'a backend outage must not invalidate the session');
  });

  test('refresh 401 (real expired session) marks the user unauthenticated', async () => {
    let loggedOut = false;
    setUnauthenticatedHandler(() => {
      loggedOut = true;
    });
    stubFetch(async () => json(401, { success: false, error: { code: 'REFRESH_INVALID', message: 'no session' } }));
    await assert.rejects(() => apiRequest('/api/v1/users/me'));
    assert.equal(loggedOut, true);
  });

  test('login does not invoke the refresh interceptor (no recursive retry loop)', async () => {
    let refreshCount = 0;
    stubFetch(async (call) => {
      if (call.url.includes('/auth/refresh')) {
        refreshCount += 1;
        return ok({});
      }
      return json(401, { success: false, error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' } });
    });
    await assert.rejects(
      () => authLogin({ email: 'a@b.c', password: 'wrong-password-123' }),
      (err: unknown) => err instanceof ApiError && err.status === 401,
    );
    assert.equal(refreshCount, 0, 'the login endpoint must not trigger token refresh');
  });

  test('restore(): network failure rejects (caller shows offline), 401 resolves null (anonymous)', async () => {
    stubFetch(() => Promise.reject(new TypeError('fetch failed')));
    await assert.rejects(
      () => refreshSession(),
      (err: unknown) => err instanceof ApiError && err.isNetworkError,
    );
    stubFetch(() => Promise.resolve(json(401, { success: false })));
    assert.equal(await refreshSession(), null, 'a real 401 restores to "anonymous", not an error');
  });
});
