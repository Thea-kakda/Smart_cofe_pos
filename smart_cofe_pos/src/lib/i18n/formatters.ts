import { SupportedLocale } from '../../types/locale';
import { getLocaleMeta } from './config';

/**
 * Currency formatter with zero client-side conversion.
 * Uses Intl.NumberFormat based on active locale and backend-provided currency code.
 */
export function formatCurrency(
  amount: number,
  currencyCode: string = 'USD',
  locale: SupportedLocale = 'en-US'
): string {
  const safeAmount = typeof amount === 'number' && !isNaN(amount) ? amount : 0;
  try {
    const isZeroDecimal = currencyCode === 'KHR' || currencyCode === 'VND' || currencyCode === 'IDR';
    const formatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currencyCode,
      minimumFractionDigits: isZeroDecimal ? 0 : 2,
      maximumFractionDigits: isZeroDecimal ? 0 : 2,
    });
    return formatter.format(safeAmount);
  } catch {
    // Fallback in case of unsupported currency formatting
    return `${currencyCode} ${safeAmount.toLocaleString()}`;
  }
}

/**
 * Formats full Date & Time according to active locale and store timezone.
 */
export function formatDateTime(
  dateInput?: string | number | Date | null,
  locale: SupportedLocale = 'en-US',
  timezone?: string
): string {
  if (!dateInput) return '-';
  try {
    const date = typeof dateInput === 'string' || typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
    if (isNaN(date.getTime())) return '-';

    const tz = timezone || getLocaleMeta(locale).timezone;
    const formatter = new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: locale === 'en-US' || locale === 'km-KH',
      timeZone: tz,
    });
    return formatter.format(date);
  } catch {
    try {
      return new Date(dateInput).toLocaleString();
    } catch {
      return '-';
    }
  }
}

/**
 * Formats Time only according to active locale and store timezone.
 */
export function formatTime(
  dateInput?: string | number | Date | null,
  locale: SupportedLocale = 'en-US',
  timezone?: string
): string {
  if (!dateInput) return '-';
  try {
    const date = typeof dateInput === 'string' || typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
    if (isNaN(date.getTime())) return '-';

    const tz = timezone || getLocaleMeta(locale).timezone;
    const formatter = new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: locale === 'en-US' || locale === 'km-KH',
      timeZone: tz,
    });
    return formatter.format(date);
  } catch {
    try {
      return new Date(dateInput).toLocaleTimeString();
    } catch {
      return '-';
    }
  }
}

/**
 * Formats elapsed waiting time (e.g. "4m 12s", "4 នាទី", "4 ph", "4 mnt")
 */
export function formatElapsedTime(
  dateInput: string | number | Date,
  locale: SupportedLocale = 'en-US'
): string {
  try {
    const date = typeof dateInput === 'string' || typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
    const diffMs = Math.max(0, Date.now() - date.getTime());
    const totalSecs = Math.floor(diffMs / 1000);
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;

    if (locale === 'km-KH') {
      if (mins === 0) return `${secs} វិនាទី`;
      return `${mins} នាទី ${secs} វិ`;
    }
    if (locale === 'vi-VN') {
      if (mins === 0) return `${secs} giây`;
      return `${mins} phút ${secs}s`;
    }
    if (locale === 'id-ID') {
      if (mins === 0) return `${secs} dtk`;
      return `${mins} mnt ${secs}d`;
    }

    // Default en-US
    if (mins === 0) return `${secs}s`;
    return `${mins}m ${secs}s`;
  } catch {
    return '0m';
  }
}

/**
 * Formats plain numbers according to active locale.
 */
export function formatNumber(
  value: number,
  locale: SupportedLocale = 'en-US',
  decimals?: number
): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals ?? 0,
    maximumFractionDigits: decimals ?? 2,
  }).format(value);
}
