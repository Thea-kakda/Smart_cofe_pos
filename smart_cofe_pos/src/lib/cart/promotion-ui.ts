/**
 * POS promotion UI safety (Phase B2 Part 1 / Phase B3 reuse).
 *
 * The cashier surface must never render internal engineering text — no
 * "BACKEND API GAP", class names, stack traces, routes or SQL. Every failure is
 * mapped to a localized dictionary key here; the raw Error message is never
 * returned to rendered state.
 */

export const PROMOTION_UI = {
  unavailable: 'cart.promotionsUnavailable',
} as const;

/** Substrings that mark developer-facing text which must never reach the UI. */
const INTERNAL_MARKERS = [
  'BACKEND API GAP',
  'Caused by',
  'Exception',
  '/api/',
  'SQL',
  'psql',
  'constraint',
  'javax.',
  'jakarta.',
  'com.smartcoffee',
];

export function containsInternalDetail(message: string): boolean {
  const lower = message.toLowerCase();
  return INTERNAL_MARKERS.some((marker) => lower.includes(marker.toLowerCase()));
}

/**
 * A legacy/unexpected failure (including the retired BackendGapError) can only
 * ever surface as the localized "not available yet" key. The raw message is
 * discarded by construction.
 */
export function promotionErrorKey(_error: unknown): string {
  return PROMOTION_UI.unavailable;
}
