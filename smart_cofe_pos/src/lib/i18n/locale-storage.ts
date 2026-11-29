import { SupportedLocale } from '../../types/locale';
import { isSupportedLocale } from './config';

const STORAGE_KEY = 'smart_pos_preferred_locale';

export function getStoredLocale(): SupportedLocale | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw && isSupportedLocale(raw)) {
      return raw;
    }
  } catch {
    // Safe storage access fallback
  }
  return null;
}

export function setStoredLocale(locale: SupportedLocale): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Safe storage access fallback
  }
}
