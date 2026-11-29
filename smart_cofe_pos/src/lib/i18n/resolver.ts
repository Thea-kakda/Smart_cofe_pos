import { LocalizedText, SupportedLocale } from '../../types/locale';

/**
 * Normalizes localized backend content with strict fallback order:
 * 1. Exact active locale (e.g. 'km-KH')
 * 2. Matching base language (e.g. 'km')
 * 3. English ('en-US' or 'en')
 * 4. First available backend value
 * 5. Safe untranslated fallback string
 */
export function resolveLocalizedText(
  value: LocalizedText | string | undefined | null,
  activeLocale: SupportedLocale = 'en-US',
  fallback: string = ''
): string {
  if (!value) return fallback;
  if (typeof value === 'string') return value;

  // 1. Exact active locale
  if (value[activeLocale]) {
    return value[activeLocale]!;
  }

  // 2. Matching base language code (e.g. 'km' from 'km-KH')
  const baseLang = activeLocale.split('-')[0];
  if (value[baseLang]) {
    return value[baseLang]!;
  }

  for (const key of Object.keys(value)) {
    if (key.startsWith(`${baseLang}-`)) {
      const match = value[key];
      if (match) return match;
    }
  }

  // 3. English
  if (value['en-US']) return value['en-US']!;
  if (value['en']) return value['en']!;

  // 4. First available non-empty string in dictionary
  const firstValue = Object.values(value).find((v) => typeof v === 'string' && v.trim().length > 0);
  if (firstValue) return firstValue;

  // 5. Fallback
  return fallback;
}
