/**
 * Pure toast state helpers shared by the ToastContext and the Toaster.
 *
 * Kept dependency-free (no React, no DOM) so the queue rules — deduplication,
 * the visible cap, dismissal — are unit-testable in isolation with node:test.
 * The provider owns id generation and auto-dismiss timers; this module only
 * answers "what should the list look like after this action".
 */

export type ToastKind = 'success' | 'error' | 'warning' | 'info';

export interface Toast {
  id: string;
  kind: ToastKind;
  /** Already-localized display text; the caller translates, the queue stays locale-agnostic. */
  message: string;
  /** Auto-dismiss delay in ms. 0 (or negative) means the toast is sticky. */
  duration: number;
}

/** Never stack more than this many toasts; the oldest is dropped first. */
export const MAX_VISIBLE_TOASTS = 5;

/** Default lifetimes per kind (errors/warnings linger a touch longer). */
export const DEFAULT_DURATION: Record<ToastKind, number> = {
  success: 4000,
  info: 4000,
  warning: 6000,
  error: 7000,
};

/**
 * Identity used to suppress duplicates: the same kind + message must not appear
 * twice at once (double submits, retried actions, StrictMode effects).
 */
export function toastDedupeKey(toast: Pick<Toast, 'kind' | 'message'>): string {
  return `${toast.kind}::${toast.message.trim().toLowerCase()}`;
}

/**
 * Append a toast, dropping the oldest when over the cap.
 *
 * Deduplication: if an identical (kind, message) toast is already visible the
 * queue is returned unchanged — no duplicate stacking. Otherwise the new toast
 * goes on the end and the window is trimmed to MAX_VISIBLE_TOASTS.
 */
export function pushToast(list: Toast[], toast: Toast, max: number = MAX_VISIBLE_TOASTS): Toast[] {
  const key = toastDedupeKey(toast);
  if (list.some((t) => toastDedupeKey(t) === key)) return list;
  const next = [...list, toast];
  return next.length > max ? next.slice(next.length - max) : next;
}

/** Remove one toast by id; returns a new array only when it was present. */
export function removeToast(list: Toast[], id: string): Toast[] {
  if (!list.some((t) => t.id === id)) return list;
  return list.filter((t) => t.id !== id);
}

/** Clear everything (e.g. on logout / view teardown). */
export function clearToasts(): Toast[] {
  return [];
}
