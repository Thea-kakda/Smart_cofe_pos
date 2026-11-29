/**
 * dev-config unit tests (node:test via `pnpm test`).
 * Covers §15 "server configuration": PORT/WS parsing, defaults, invalid
 * values, proxy target parsing, and the no-double-/api/v1-prefix guarantee.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  ConfigError,
  DEFAULT_PORT,
  DEFAULT_PROXY_TARGET,
  normalizeApiBaseUrl,
  normalizeProxyTarget,
  parseDevConfig,
  parsePort,
  targetHostPort,
} from '../lib/dev-config';

describe('parsePort', () => {
  test('falls back to the default when unset or blank', () => {
    assert.equal(parsePort(undefined, DEFAULT_PORT, 'PORT'), 3005);
    assert.equal(parsePort('', DEFAULT_PORT, 'PORT'), 3005);
    assert.equal(parsePort('  ', DEFAULT_PORT, 'PORT'), 3005);
  });

  test('accepts valid integer ports', () => {
    assert.equal(parsePort('3000', DEFAULT_PORT, 'PORT'), 3000);
    assert.equal(parsePort('65535', DEFAULT_PORT, 'PORT'), 65535);
  });

  test('rejects invalid ports loudly instead of silently defaulting', () => {
    for (const bad of ['abc', '0', '-1', '65536', '30.5', '3000abc']) {
      assert.throws(() => parsePort(bad, DEFAULT_PORT, 'PORT'), ConfigError, `should reject ${bad}`);
    }
  });

  test('error message names the offending key and value', () => {
    assert.throws(() => parsePort('nope', 3005, 'PORT'), /PORT="nope" is not a valid TCP port/);
  });
});

describe('normalizeProxyTarget', () => {
  test('defaults to the IPv4 loopback backend', () => {
    assert.equal(normalizeProxyTarget(undefined), 'http://127.0.0.1:8080');
    assert.equal(DEFAULT_PROXY_TARGET, 'http://127.0.0.1:8080');
  });

  test('strips trailing slashes', () => {
    assert.equal(normalizeProxyTarget('http://127.0.0.1:8080/'), 'http://127.0.0.1:8080');
    assert.equal(normalizeProxyTarget('http://127.0.0.1:8080///'), 'http://127.0.0.1:8080');
  });

  test('tolerates an accidental /api or /api/v1 suffix (double-prefix prevention)', () => {
    assert.equal(normalizeProxyTarget('http://127.0.0.1:8080/api'), 'http://127.0.0.1:8080');
    assert.equal(normalizeProxyTarget('http://127.0.0.1:8080/api/v1'), 'http://127.0.0.1:8080');
    assert.equal(normalizeProxyTarget('http://127.0.0.1:8080/api/v1/'), 'http://127.0.0.1:8080');
  });

  test('rejects non-URL and non-http values', () => {
    assert.throws(() => normalizeProxyTarget('localhost:8080'), ConfigError);
    assert.throws(() => normalizeProxyTarget('ftp://host/x'), ConfigError);
    assert.throws(() => normalizeProxyTarget('http://127.0.0.1:8080/somewhere'), ConfigError);
  });
});

describe('normalizeApiBaseUrl', () => {
  test('empty stays empty (same-origin dev proxy mode)', () => {
    assert.deepEqual(normalizeApiBaseUrl(''), { value: '', correctedDoublePrefix: false });
    assert.deepEqual(normalizeApiBaseUrl(undefined), { value: '', correctedDoublePrefix: false });
  });

  test('a /api/v1 suffix is stripped and reported (endpoints already carry the prefix)', () => {
    const r = normalizeApiBaseUrl('http://127.0.0.1:8080/api/v1');
    assert.equal(r.value, 'http://127.0.0.1:8080');
    assert.equal(r.correctedDoublePrefix, true);
  });

  test('a plain origin passes through untouched', () => {
    const r = normalizeApiBaseUrl('https://api.example.com');
    assert.equal(r.value, 'https://api.example.com');
    assert.equal(r.correctedDoublePrefix, false);
  });
});

describe('parseDevConfig', () => {
  test('safe local defaults with no environment at all', () => {
    const cfg = parseDevConfig({});
    assert.equal(cfg.port, 3005);
    assert.equal(cfg.host, '0.0.0.0');
    assert.equal(cfg.proxyTarget, 'http://127.0.0.1:8080');
    assert.equal(cfg.isProd, false);
    assert.equal(cfg.hmrEnabled, true);
  });

  test('PORT and API_PROXY_TARGET are honored', () => {
    const cfg = parseDevConfig({ PORT: '3006', API_PROXY_TARGET: 'http://127.0.0.1:9090/' });
    assert.equal(cfg.port, 3006);
    assert.equal(cfg.proxyTarget, 'http://127.0.0.1:9090');
  });

  test('DISABLE_HMR and NODE_ENV map through', () => {
    const cfg = parseDevConfig({ DISABLE_HMR: 'true', NODE_ENV: 'production' });
    assert.equal(cfg.hmrEnabled, false);
    assert.equal(cfg.isProd, true);
  });

  test('an invalid PORT aborts startup instead of drifting to another port', () => {
    assert.throws(() => parseDevConfig({ PORT: 'not-a-port' }), ConfigError);
  });
});

describe('targetHostPort', () => {
  test('extracts host and port for the reachability probe', () => {
    assert.deepEqual(targetHostPort('http://127.0.0.1:8080'), { host: '127.0.0.1', port: 8080 });
    assert.deepEqual(targetHostPort('https://api.example.com'), { host: 'api.example.com', port: 443 });
  });
});
