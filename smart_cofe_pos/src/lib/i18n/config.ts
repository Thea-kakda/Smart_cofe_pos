import { LocaleMeta, SupportedLocale } from '../../types/locale';

export const DEFAULT_LOCALE: SupportedLocale = 'en-US';

export const SUPPORTED_LOCALES: LocaleMeta[] = [
  {
    code: 'en',
    locale: 'en-US',
    name: 'English (US)',
    nativeLabel: 'English',
    currency: 'USD',
    timezone: 'Asia/Phnom_Penh',
    dateFormat: 'MMM d, yyyy h:mm a',
  },
  {
    code: 'km',
    locale: 'km-KH',
    name: 'Khmer (Cambodia)',
    nativeLabel: 'ខ្មែរ',
    currency: 'KHR',
    timezone: 'Asia/Phnom_Penh',
    dateFormat: 'd MMM yyyy h:mm a',
  },
  {
    code: 'vi',
    locale: 'vi-VN',
    name: 'Vietnamese (Vietnam)',
    nativeLabel: 'Tiếng Việt',
    currency: 'VND',
    timezone: 'Asia/Ho_Chi_Minh',
    dateFormat: 'dd/MM/yyyy HH:mm',
  },
  {
    code: 'id',
    locale: 'id-ID',
    name: 'Indonesian (Indonesia)',
    nativeLabel: 'Bahasa Indonesia',
    currency: 'IDR',
    timezone: 'Asia/Jakarta',
    dateFormat: 'dd/MM/yyyy HH:mm',
  },
];

export const FUTURE_LOCALES = [
  { locale: 'th-TH', nativeLabel: 'ไทย' },
  { locale: 'zh-CN', nativeLabel: '简体中文' },
  { locale: 'zh-TW', nativeLabel: '繁體中文' },
  { locale: 'ja-JP', nativeLabel: '日本語' },
  { locale: 'ko-KR', nativeLabel: '한국어' },
  { locale: 'ms-MY', nativeLabel: 'Bahasa Melayu' },
  { locale: 'fil-PH', nativeLabel: 'Filipino' },
  { locale: 'lo-LA', nativeLabel: 'ລາວ' },
  { locale: 'my-MM', nativeLabel: 'မြန်မာ' },
];

export function isSupportedLocale(locale: string): locale is SupportedLocale {
  return SUPPORTED_LOCALES.some((l) => l.locale === locale);
}

export function getLocaleMeta(locale: SupportedLocale): LocaleMeta {
  return SUPPORTED_LOCALES.find((l) => l.locale === locale) || SUPPORTED_LOCALES[0];
}
