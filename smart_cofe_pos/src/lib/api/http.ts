/**
 * Single application HTTP client for the Staff POS (Checkpoint 11).
 *
 * This replaces the previous mock transport (simulateNetworkDelay + mockDb) on
 * every completed production path. Responsibilities, mirroring the dashboard's
 * approved CP7 layer:
 * - base URL resolution: VITE_API_BASE_URL, empty = same-origin behind the Vite
 *   dev proxy (proxied to the Spring Boot backend); the httpOnly refresh_token
 *   cookie only works same-origin, so a direct cross-origin base URL requires
 *   backend CORS that does not currently exist;
 * - Authorization: Bearer injection from an in-memory access token only; the
 *   token is NEVER persisted to localStorage;
 * - credentials: 'include' so the refresh cookie rides on /api/v1/auth/*;
 * - silent single-flight refresh on an expired access token, then one replay;
 * - ApiResponse<T> envelope unwrapping and request-id propagation;
 * - ApiErrorResponse -> ApiError (status, code, requestId, field details);
 * - safe per-request timeout plus caller AbortSignal support;
 * - retry exactly once for safe reads (GET) on transient transport failures.
 *
 * Financial integrity: this layer performs no arithmetic. It only moves the
 * backend's authoritative JSON. Money math lives in BigDecimal on the server.
 */

// Defensive access: under plain Node (tsx --test) import.meta.env does not exist.
const ENV = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {});
const RAW_BASE_URL = (ENV.VITE_API_BASE_URL ?? '').toString();
export const API_BASE_URL = RAW_BASE_URL.replace(/\/+$/, '');

const DEFAULT_TIMEOUT_MS = 15_000;
const AUTH_PATHS = new Set([
  '/api/v1/auth/login',
  '/api/v1/auth/register',
  '/api/v1/auth/refresh',
  '/api/v1/auth/logout',
  '/api/v1/auth/logout-all',
]);

/* ------------------------------------------------------------------ types */

export interface ValidationDetail {
  field?: string;
  issue?: string;
  message?: string;
}

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  requestId?: string;
  timestamp?: string;
  error?: { code?: string; message?: string; details?: ValidationDetail[] };
}

export interface RequestMeta {
  requestId?: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
    readonly details: ValidationDetail[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
  /**
   * Backend downtime signature: transport failure (0) or a gateway-class error
   * (the dev proxy answers 502 BACKEND_UNREACHABLE when Spring Boot is offline).
   * Distinct from 401 on purpose — an outage must never be reported as
   * invalid credentials.
   */
  get isBackendDown(): boolean {
    return this.status === 0 || this.status === 502 || this.status === 503 || this.status === 504;
  }
  get isUnauthorized(): boolean {
    return this.status === 401;
  }
  get isForbidden(): boolean {
    return this.status === 403;
  }
  get isConflict(): boolean {
    return this.status === 409;
  }
  get isUnprocessable(): boolean {
    return this.status === 422;
  }
}

/** Thrown when the UI needs a capability the backend does not expose yet. */
export class BackendGapError extends Error {
  constructor(readonly capability: string) {
    super(`BACKEND API GAP: ${capability}`);
    this.name = 'BackendGapError';
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Set false for pre-auth calls so no Authorization header / 401 refresh runs. */
  auth?: boolean;
  /** Set false to disable the single automatic retry of failed GETs (polling). */
  retry?: boolean;
}

/* ------------------------------------------------------------ token store */

let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}
export function getAccessToken(): string | null {
  return accessToken;
}

type UnauthenticatedListener = () => void;
let unauthenticatedHandler: UnauthenticatedListener | null = null;

/** Register a callback fired when the session can no longer be refreshed. */
export function setUnauthenticatedHandler(fn: UnauthenticatedListener | null): void {
  unauthenticatedHandler = fn;
}

/* -------------------------------------------------------- refresh handling */

export interface AuthSession {
  userId: string;
  fullName: string;
  email: string;
  preferredLanguage: string;
  accessToken: string;
}

let refreshInFlight: Promise<AuthSession | null> | null = null;

async function performRefresh(): Promise<AuthSession | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      setAccessToken(null);
      return null;
    }
    const body = (await res.json()) as ApiEnvelope<AuthSession>;
    if (!body.success || !body.data?.accessToken) {
      setAccessToken(null);
      return null;
    }
    setAccessToken(body.data.accessToken);
    return body.data;
  } catch (err) {
    // A transport failure is NOT an invalid session. Rethrow so callers can
    // distinguish "backend offline" from "credentials rejected" (401 -> null).
    throw toNetworkError(err, '/api/v1/auth/refresh');
  }
}

/** Single-flight session refresh; concurrent callers share one request. */
export function refreshSession(): Promise<AuthSession | null> {
  if (!refreshInFlight) {
    refreshInFlight = performRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

/* ------------------------------------------------------------- primitives */

function withTimeout(
  timeoutMs: number,
  callerSignal?: AbortSignal,
): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(
    () => controller.abort(new DOMException('Request timeout', 'TimeoutError')),
    timeoutMs,
  );
  const onCallerAbort = () => controller.abort(callerSignal?.reason);
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort(callerSignal.reason);
    else callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }
  return {
    signal: controller.signal,
    clear: () => {
      globalThis.clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onCallerAbort);
    },
  };
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const base = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return base;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

function toNetworkError(err: unknown, path: string): ApiError {
  if (err instanceof DOMException && err.name === 'TimeoutError') {
    return new ApiError(0, 'TIMEOUT_ERROR', `The request to ${path} timed out. Please try again.`);
  }
  if (err instanceof DOMException && err.name === 'AbortError') {
    return new ApiError(0, 'ABORTED', `The request to ${path} was cancelled.`);
  }
  const message = err instanceof Error ? err.message : 'Network request failed';
  return new ApiError(0, 'NETWORK_ERROR', message);
}

async function parseEnvelope<T>(res: Response, path: string): Promise<{ data: T; meta: RequestMeta }> {
  // 204 No Content (logout) has no envelope.
  if (res.status === 204) {
    return { data: undefined as T, meta: { requestId: res.headers.get('X-Request-Id') ?? undefined } };
  }
  let body: ApiEnvelope<T> | null = null;
  try {
    body = (await res.json()) as ApiEnvelope<T>;
  } catch {
    body = null;
  }
  const requestId = body?.requestId ?? res.headers.get('X-Request-Id') ?? undefined;

  if (!res.ok || !body || body.success === false) {
    const code = body?.error?.code ?? (res.status === 404 ? 'NOT_FOUND' : `HTTP_${res.status}`);
    const message = body?.error?.message ?? `Request to ${path} failed with status ${res.status}.`;
    throw new ApiError(res.status, code, message, requestId, body?.error?.details ?? []);
  }
  return { data: body.data as T, meta: { requestId } };
}

/* ----------------------------------------------------------- core request */

async function execute<T>(
  path: string,
  options: RequestOptions = {},
  retried = false,
): Promise<{ data: T; meta: RequestMeta }> {
  const method = options.method ?? 'GET';
  const useAuth = options.auth !== false && !AUTH_PATHS.has(path);
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (useAuth && accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  const { signal, clear } = withTimeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, options.signal);
  let res: Response;
  try {
    res = await fetch(buildUrl(path, options.query), {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: 'include',
      signal,
    });
  } catch (err) {
    clear();
    const safeRead = method === 'GET';
    const transient =
      !(err instanceof DOMException && err.name === 'AbortError') ||
      (err as DOMException).message === 'Request timeout';
    if (safeRead && options.retry !== false && !retried && transient && !options.signal?.aborted) {
      await new Promise((r) => setTimeout(r, 300));
      return execute<T>(path, options, true);
    }
    throw toNetworkError(err, path);
  }
  clear();

  if (res.status === 401 && useAuth && !retried) {
    let session: AuthSession | null;
    try {
      session = await refreshSession();
    } catch {
      // Refresh failed on the NETWORK, not on credentials: keep the session
      // state untouched and report the outage. Never log the user out because
      // the backend is down.
      throw new ApiError(0, 'NETWORK_ERROR', `The backend could not be reached while refreshing the session for ${path}.`);
    }
    if (session) {
      return execute<T>(path, options, true);
    }
    unauthenticatedHandler?.();
  }

  return parseEnvelope<T>(res, path);
}

export async function apiRequest<T>(path: string, options?: RequestOptions): Promise<T> {
  const { data } = await execute<T>(path, options);
  return data;
}

export async function apiRequestWithMeta<T>(
  path: string,
  options?: RequestOptions,
): Promise<{ data: T; requestId?: string }> {
  const { data, meta } = await execute<T>(path, options);
  return { data, requestId: meta.requestId };
}

export const api = {
  get: <T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'DELETE' }),
};

/* ---------------------------------------------------------- auth endpoints */

export interface LoginPayload {
  email: string;
  password: string;
}

export async function authLogin(payload: LoginPayload): Promise<AuthSession> {
  const session = await apiRequest<AuthSession>('/api/v1/auth/login', {
    method: 'POST',
    body: payload,
    auth: false,
  });
  setAccessToken(session.accessToken);
  return session;
}

export async function authLogout(): Promise<void> {
  try {
    await apiRequest<void>('/api/v1/auth/logout', { method: 'POST', auth: false });
  } finally {
    setAccessToken(null);
  }
}

/** RFC 4122 v4 id used for the backend Idempotency-Key header (orders/payments/production). */
export function idempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  // Fallback UUID v4 for older contexts.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
