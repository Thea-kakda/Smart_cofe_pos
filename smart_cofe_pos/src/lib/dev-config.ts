/**
 * Pure development-runtime configuration for the POS dev server (server.ts).
 *
 * Everything the boot sequence needs to decide — HTTP port, bind host, the
 * Express->Spring Boot proxy target, and the browser-visible API base — is
 * resolved and validated HERE so it can be unit-tested without starting
 * anything. No secrets, no side effects, no Node/browser globals.
 *
 * Port policy (see README "Local development"):
 * - Customer Web .......... 3000
 * - Management Dashboard .. 5173 (its own vite script overrides to 3000; see README caveat)
 * - POS HTTP .............. 3005   (PORT)
 * - POS HMR WebSocket ..... shares the POS HTTP port (no standalone 24678)
 * - Spring Boot backend ... 8080   (API_PROXY_TARGET)
 */

export const DEFAULT_PORT = 3005;
export const DEFAULT_HOST = '0.0.0.0';
/** 127.0.0.1, not localhost: Node may resolve localhost to ::1 while Tomcat listens on IPv4. */
export const DEFAULT_PROXY_TARGET = 'http://127.0.0.1:8080';

/** Config values are invalid — the server must refuse to start with a clear reason. */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

/**
 * Parse a TCP port from a raw env/argv string. Non-numeric or out-of-range
 * values are a hard configuration error, never a silent fallback — a silently
 * "helpful" default port is how POS instances ended up scattered across 3000/3005.
 */
export function parsePort(raw: string | undefined, fallback: number, key: string): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new ConfigError(`${key}="${raw}" is not a valid TCP port (expected integer 1-65535).`);
  }
  return n;
}

/**
 * Normalize the Node-side proxy target: require an http(s) URL and strip any
 * trailing slash AND any accidentally included /api or /api/v1 path. The
 * browser requests already carry /api/v1, so a target with a path would create
 * the double prefix /api/v1/api/v1/auth/login.
 */
export function normalizeProxyTarget(raw: string | undefined): string {
  const value = (raw ?? DEFAULT_PROXY_TARGET).trim().replace(/\/+$/, '');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError(`API_PROXY_TARGET="${raw}" is not an absolute URL (expected http://host:port).`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ConfigError(`API_PROXY_TARGET="${raw}" must use http:// or https://.`);
  }
  const path = url.pathname.replace(/\/+$/, '');
  if (path === '' || path === '/') return `${url.origin}`;
  // Tolerate "http://127.0.0.1:8080/api/v1" by dropping the redundant prefix.
  const stripped = path.replace(/^(\/api)?(\/v1)?$/, '');
  if (stripped === '') return `${url.origin}`;
  throw new ConfigError(
    `API_PROXY_TARGET="${raw}" must point at the backend root (path is added by the browser request itself).`,
  );
}

/**
 * Normalize the browser-visible API base. It must be either empty
 * (same-origin behind the dev/Express proxy — the recommended default) or an
 * origin with NO /api/v1 suffix; every endpoint constant already includes it.
 * Returns the corrected value plus whether a double prefix had to be stripped.
 */
export function normalizeApiBaseUrl(raw: string | undefined): { value: string; correctedDoublePrefix: boolean } {
  const value = (raw ?? '').toString().trim().replace(/\/+$/, '');
  const stripped = value.replace(/^(.*?)(\/api)(\/v1)?$/i, '$1');
  return { value: stripped, correctedDoublePrefix: stripped !== value };
}

export interface DevConfig {
  port: number;
  host: string;
  proxyTarget: string;
  isProd: boolean;
  hmrEnabled: boolean;
}

/** Resolve + validate the full startup configuration from the environment. */
export function parseDevConfig(env: NodeJS.ProcessEnv): DevConfig {
  return {
    port: parsePort(env.PORT, DEFAULT_PORT, 'PORT'),
    host: (env.HOST ?? DEFAULT_HOST).trim() || DEFAULT_HOST,
    proxyTarget: normalizeProxyTarget(env.API_PROXY_TARGET),
    isProd: env.NODE_ENV === 'production',
    hmrEnabled: env.DISABLE_HMR !== 'true',
  };
}

/** Host/port of the proxy target, for the lightweight TCP reachability probe. */
export function targetHostPort(proxyTarget: string): { host: string; port: number } {
  const url = new URL(proxyTarget);
  return {
    host: url.hostname,
    port: Number(url.port) || (url.protocol === 'https:' ? 443 : 80),
  };
}

/** Startup summary lines. Non-sensitive by construction — never log secrets. */
export function startupLines(cfg: DevConfig, backendReachable: boolean): string[] {
  return [
    `  POS app           http://${cfg.host === '0.0.0.0' ? 'localhost' : cfg.host}:${cfg.port}`,
    `  API proxy target  ${cfg.proxyTarget}  [backend ${backendReachable ? 'REACHABLE' : 'OFFLINE' + ' — API calls will fail until Spring Boot is started on that port'}]`,
    `  HMR WebSocket     shares the POS HTTP port (mode: ${cfg.hmrEnabled ? 'dev' : 'disabled'})`,
    `  Environment       ${cfg.isProd ? 'production (served from dist/)' : 'development (embedded Vite)'}`,
    `  Mock transport    none wired — all /api/v1 calls go to the proxied backend`,
  ];
}

