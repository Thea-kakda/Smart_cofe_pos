export type SupportedLocale = 'en-US' | 'km-KH' | 'vi-VN' | 'id-ID';

export type LanguageCode = 'en' | 'km' | 'vi' | 'id';

export type FutureLocale =
  | 'th-TH'
  | 'zh-CN'
  | 'zh-TW'
  | 'ja-JP'
  | 'ko-KR'
  | 'ms-MY'
  | 'fil-PH'
  | 'lo-LA'
  | 'my-MM';

export interface LocaleMeta {
  code: LanguageCode;
  locale: SupportedLocale;
  name: string;
  nativeLabel: string;
  currency: string;
  timezone: string;
  dateFormat: string;
  dir?: 'ltr' | 'rtl';
}

export type LocalizedText = {
  [key in SupportedLocale]?: string;
} & {
  [key: string]: string | undefined;
};

export interface LocalePreference {
  locale: SupportedLocale;
  updatedAt: string;
}

export type LocaleDictionary = Record<string, string>;
