/**
 * The one canonical notification-polling owner for the POS.
 *
 * Replaces the bare setInterval in App.tsx, whose failure modes were exactly
 * what the runtime logs showed:
 * - during a backend outage every interval fired an extra automatic GET retry
 *   (two identical /notifications?size=50 requests per minute, forever);
 * - a console.error per failure flooded the terminal;
 * - polling ignored auth restoration, tab visibility, and browser offline.
 *
 * Contract enforced here:
 * - one in-flight fetch at a time (ticks never stack);
 * - one timer, always cleared before rescheduling;
 * - bounded exponential backoff while the backend is down, reset on success;
 * - outage/recovery logged once per transition (no repeated toasts/console spam);
 * - pause while the tab is hidden or the browser is offline, immediate refetch
 *   on resume/reconnect;
 * - start()/stop() are idempotent, so a StrictMode remount cannot create a
 *   second timer, and skipInitialFetch lets the caller dedupe the mount fetch.
 *
 * Browser globals are accessed defensively so the class also runs under
 * plain Node (tsx --test with fake timers).
 */

import { ApiError } from '../api/http';

export interface NotificationPollerOptions {
  /** One fetch cycle. Throw an ApiError to classify the failure. */
  fetch: () => Promise<void>;
  intervalMs?: number;
  maxBackoffMs?: number;
  logger?: Pick<Console, 'warn'>;
}

type TimerHandle = ReturnType<typeof setTimeout>;

const hasBrowserEnv = (): boolean => typeof document !== 'undefined' && typeof window !== 'undefined';

export class NotificationPoller {
  private readonly fetch: () => Promise<void>;
  private readonly intervalMs: number;
  private readonly maxBackoffMs: number;
  private readonly logger: Pick<Console, 'warn'>;

  private timer: TimerHandle | null = null;
  private running = false;
  private inFlight = false;
  private consecutiveFailures = 0;
  private outageAnnounced = false;
  private lastQuietErrorCode: string | null = null;

  constructor(options: NotificationPollerOptions) {
    this.fetch = options.fetch;
    this.intervalMs = options.intervalMs ?? 60_000;
    this.maxBackoffMs = options.maxBackoffMs ?? 5 * 60_000;
    this.logger = options.logger ?? console;
  }

  /**
   * `skipInitialFetch` is for React StrictMode's double setup: the second
   * start() keeps the schedule without issuing a duplicate immediate request.
   */
  start(opts?: { skipInitialFetch?: boolean }): void {
    if (this.running) return;
    this.running = true;
    if (hasBrowserEnv()) {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
      window.addEventListener('online', this.onOnline);
      window.addEventListener('offline', this.onOffline);
    }
    if (!opts?.skipInitialFetch) void this.tick();
    this.schedule(this.intervalMs);
  }

  stop(): void {
    this.running = false;
    this.clearTimer();
    if (hasBrowserEnv()) {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
      window.removeEventListener('online', this.onOnline);
      window.removeEventListener('offline', this.onOffline);
    }
  }

  /** Manual refresh (drawer button / offline "Retry"): immediate fetch, normal cadence resumes. */
  refreshNow(): void {
    void this.tick();
  }

  /** True while the last cycle classified the backend as unreachable. */
  get isBackoffActive(): boolean {
    return this.consecutiveFailures > 0;
  }

  private onVisibilityChange = (): void => {
    if (!this.running) return;
    if (document.hidden) {
      this.clearTimer(); // no point fetching into a closed tab
    } else {
      void this.tick();
      this.schedule(this.nextDelay());
    }
  };

  private onOnline = (): void => {
    if (!this.running) return;
    this.consecutiveFailures = 0;
    void this.tick();
    this.schedule(this.intervalMs);
  };

  private onOffline = (): void => {
    // Browser reports no connectivity: stop fetching; events will resume us.
    this.clearTimer();
  };

  private nextDelay(): number {
    if (this.consecutiveFailures === 0) return this.intervalMs;
    const factor = Math.min(2 ** Math.min(this.consecutiveFailures, 3), this.maxBackoffMs / this.intervalMs);
    return Math.min(this.intervalMs * factor, this.maxBackoffMs);
  }

  private schedule(ms: number): void {
    this.clearTimer();
    if (!this.running) return;
    this.timer = setTimeout(() => void this.tick(), ms);
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private async tick(): Promise<void> {
    if (!this.running || this.inFlight) return;
    if (hasBrowserEnv() && (document.hidden || !navigator.onLine)) return;
    this.inFlight = true;
    try {
      await this.fetch();
      this.consecutiveFailures = 0;
      this.lastQuietErrorCode = null;
      if (this.outageAnnounced) {
        this.outageAnnounced = false;
        this.logger.warn('[notifications] feed restored');
      }
    } catch (err) {
      if (err instanceof ApiError && err.isBackendDown) {
        this.consecutiveFailures += 1;
        if (!this.outageAnnounced) {
          this.outageAnnounced = true;
          this.logger.warn(
            '[notifications] backend unreachable — polling backs off until connectivity returns (no per-minute retries while offline).',
          );
        }
      } else {
        // Auth or application error: the session layer owns auth recovery, so
        // keep the normal cadence — but say it once per distinct code, never
        // as an identical repeated line.
        const code = err instanceof ApiError ? err.code : 'UNKNOWN';
        if (code !== this.lastQuietErrorCode) {
          this.lastQuietErrorCode = code;
          this.logger.warn('[notifications] fetch failed:', err instanceof Error ? err.message : err);
        }
      }
    } finally {
      this.inFlight = false;
    }
    this.schedule(this.nextDelay());
  }
}
