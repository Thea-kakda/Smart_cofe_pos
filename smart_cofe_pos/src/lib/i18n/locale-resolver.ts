import { SupportedLocale } from '../../types/locale';
import { DEFAULT_LOCALE, isSupportedLocale, SUPPORTED_LOCALES } from './config';
import { getStoredLocale } from './locale-storage';

export interface ResolveLocaleParams {
  userPreferredLocale?: SupportedLocale | null;
  sessionLocale?: SupportedLocale | null;
}

/**
 * Resolves active locale according to the mandatory hierarchy:
 * 1. Authenticated Staff User preferred language returned by backend
 * 2. Explicit language selected in current application session
 * 3. Persisted non-sensitive locale preference
 * 4. Browser language
 * 5. Application default locale (en-US)
 */
export function resolveActiveLocale(params?: ResolveLocaleParams): SupportedLocale {
  // 1. Staff user profile preference
  if (params?.userPreferredLocale && isSupportedLocale(params.userPreferredLocale)) {
    return params.userPreferredLocale;
  }

  // 2. Explicit session language
  if (params?.sessionLocale && isSupportedLocale(params.sessionLocale)) {
    return params.sessionLocale;
  }

  // 3. Stored preference
  const stored = getStoredLocale();
  if (stored && isSupportedLocale(stored)) {
    return stored;
  }

  // 4. Browser language
  if (typeof navigator !== 'undefined' && navigator.language) {
    const browserLang = navigator.language.toLowerCase();
    const matched = SUPPORTED_LOCALES.find(
      (l) =>
        l.locale.toLowerCase() === browserLang ||
        l.code === browserLang.split('-')[0]
    );
    if (matched) {
      return matched.locale;
    }
  }

  // 5. Default
  return DEFAULT_LOCALE;
}
