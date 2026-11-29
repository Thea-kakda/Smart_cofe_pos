import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { LocaleDictionary, LocalizedText, SupportedLocale } from '../../types/locale';
import { DEFAULT_LOCALE, getLocaleMeta, isSupportedLocale } from './config';
import { resolveActiveLocale } from './locale-resolver';
import { setStoredLocale } from './locale-storage';
import { formatCurrency, formatDateTime, formatElapsedTime, formatNumber, formatTime } from './formatters';
import { resolveLocalizedText } from './resolver';

// Import Dictionaries
import { en } from './dictionaries/en';
import { km } from './dictionaries/km';
import { vi } from './dictionaries/vi';
import { id } from './dictionaries/id';

const DICTIONARIES: Record<SupportedLocale, LocaleDictionary> = {
  'en-US': en,
  'km-KH': km,
  'vi-VN': vi,
  'id-ID': id,
};

export interface LocaleContextType {
  locale: SupportedLocale;
  langCode: string;
  setLocale: (newLocale: SupportedLocale) => void;
  t: (key: string, fallback?: string) => string;
  resolveText: (value: LocalizedText | string | undefined | null, fallback?: string) => string;
  formatCurrency: (amount: number, currencyCode?: string) => string;
  formatDateTime: (dateInput: string | number | Date, timezone?: string) => string;
  formatTime: (dateInput: string | number | Date, timezone?: string) => string;
  formatElapsed: (dateInput: string | number | Date) => string;
  formatNumber: (value: number, decimals?: number) => string;
}

const LocaleContext = createContext<LocaleContextType | null>(null);

interface LocaleProviderProps {
  children: React.ReactNode;
  userPreferredLocale?: SupportedLocale;
  onLocalePersist?: (locale: SupportedLocale) => Promise<void>;
}

export const LocaleProvider: React.FC<LocaleProviderProps> = ({
  children,
  userPreferredLocale,
  onLocalePersist,
}) => {
  const [locale, setLocaleState] = useState<SupportedLocale>(() => {
    return resolveActiveLocale({ userPreferredLocale });
  });

  // When user profile loads or changes preferred locale, synchronize
  useEffect(() => {
    if (userPreferredLocale && isSupportedLocale(userPreferredLocale) && userPreferredLocale !== locale) {
      setLocaleState(userPreferredLocale);
    }
  }, [userPreferredLocale]);

  // Synchronize HTML document lang and dir attributes whenever locale changes
  useEffect(() => {
    if (typeof document !== 'undefined') {
      const meta = getLocaleMeta(locale);
      document.documentElement.lang = meta.code;
      document.documentElement.dir = meta.dir || 'ltr';
    }
  }, [locale]);

  const setLocale = useCallback(
    (newLocale: SupportedLocale) => {
      if (!isSupportedLocale(newLocale)) return;
      setLocaleState(newLocale);
      setStoredLocale(newLocale);
      if (onLocalePersist) {
        onLocalePersist(newLocale).catch(() => {
          // Fallback to local storage is already completed
        });
      }
    },
    [onLocalePersist]
  );

  const t = useCallback(
    (key: string, fallback?: string): string => {
      const dict = DICTIONARIES[locale] || DICTIONARIES[DEFAULT_LOCALE];
      if (dict[key]) return dict[key];
      // Fallback to English dictionary
      if (DICTIONARIES[DEFAULT_LOCALE][key]) return DICTIONARIES[DEFAULT_LOCALE][key];
      return fallback || key;
    },
    [locale]
  );

  const resolveText = useCallback(
    (value: LocalizedText | string | undefined | null, fallback: string = ''): string => {
      return resolveLocalizedText(value, locale, fallback);
    },
    [locale]
  );

  const formatCurrencyFn = useCallback(
    (amount: number, currencyCode: string = 'USD'): string => {
      return formatCurrency(amount, currencyCode, locale);
    },
    [locale]
  );

  const formatDateTimeFn = useCallback(
    (dateInput: string | number | Date, timezone?: string): string => {
      return formatDateTime(dateInput, locale, timezone);
    },
    [locale]
  );

  const formatTimeFn = useCallback(
    (dateInput: string | number | Date, timezone?: string): string => {
      return formatTime(dateInput, locale, timezone);
    },
    [locale]
  );

  const formatElapsedFn = useCallback(
    (dateInput: string | number | Date): string => {
      return formatElapsedTime(dateInput, locale);
    },
    [locale]
  );

  const formatNumberFn = useCallback(
    (value: number, decimals?: number): string => {
      return formatNumber(value, locale, decimals);
    },
    [locale]
  );

  const contextValue = useMemo<LocaleContextType>(
    () => ({
      locale,
      langCode: getLocaleMeta(locale).code,
      setLocale,
      t,
      resolveText,
      formatCurrency: formatCurrencyFn,
      formatDateTime: formatDateTimeFn,
      formatTime: formatTimeFn,
      formatElapsed: formatElapsedFn,
      formatNumber: formatNumberFn,
    }),
    [
      locale,
      setLocale,
      t,
      resolveText,
      formatCurrencyFn,
      formatDateTimeFn,
      formatTimeFn,
      formatElapsedFn,
      formatNumberFn,
    ]
  );

  return <LocaleContext.Provider value={contextValue}>{children}</LocaleContext.Provider>;
};

export function useLocale(): LocaleContextType {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error('useLocale must be used within a LocaleProvider');
  }
  return context;
}
