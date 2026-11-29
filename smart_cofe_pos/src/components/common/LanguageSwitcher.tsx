import React, { useState, useRef, useEffect } from 'react';
import { Globe, Check, ChevronDown } from 'lucide-react';
import { useLocale } from '../../lib/i18n/locale-provider';
import { SUPPORTED_LOCALES, getLocaleMeta } from '../../lib/i18n/config';
import { SupportedLocale } from '../../types/locale';

interface LanguageSwitcherProps {
  variant?: 'header' | 'compact' | 'settings';
  className?: string;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({ variant = 'header', className = '' }) => {
  const { locale, setLocale, t } = useLocale();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const currentMeta = getLocaleMeta(locale);

  // Close on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isOpen]);

  const handleSelect = (newLocale: SupportedLocale) => {
    setLocale(newLocale);
    setIsOpen(false);
    // Preserve keyboard focus on the switcher button
    buttonRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setIsOpen(false);
      buttonRef.current?.focus();
    }
  };

  if (variant === 'settings') {
    return (
      <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${className}`}>
        {SUPPORTED_LOCALES.map((item) => {
          const isSelected = item.locale === locale;
          return (
            <button
              key={item.locale}
              type="button"
              onClick={() => handleSelect(item.locale)}
              className={`flex items-center justify-between p-4 rounded-2xl border transition-all text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isSelected
                  ? 'border-primary bg-primary/10 ring-2 ring-primary/30 text-foreground'
                  : 'border-border bg-card hover:border-primary/40 hover:bg-muted text-foreground'
              }`}
            >
              <div>
                <p className="font-semibold text-foreground text-base">{item.nativeLabel}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{item.name}</p>
              </div>
              {isSelected && (
                <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
                  <Check className="w-4 h-4" />
                </div>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className={`relative inline-block ${className}`} ref={dropdownRef} onKeyDown={handleKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        id="language-switcher-button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`Change language, current: ${currentMeta.nativeLabel}`}
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-medium transition-all shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-98"
      >
        <Globe className="w-4 h-4 text-primary" aria-hidden="true" />
        <span className="font-medium">{currentMeta.nativeLabel}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label="Select language"
          className="absolute right-0 mt-1.5 w-52 rounded-2xl bg-popover text-popover-foreground border border-border shadow-xl py-1.5 z-50 animate-in fade-in slide-in-from-top-2 duration-150"
        >
          <div className="px-3 py-1.5 border-b border-border mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t('settings.language')}
            </span>
          </div>
          {SUPPORTED_LOCALES.map((item) => {
            const isSelected = item.locale === locale;
            return (
              <button
                key={item.locale}
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelect(item.locale)}
                className={`w-full px-3 py-2 text-left flex items-center justify-between text-xs transition-colors ${
                  isSelected
                    ? 'bg-primary/15 text-foreground font-semibold'
                    : 'text-foreground/80 hover:bg-muted hover:text-foreground'
                }`}
              >
                <div className="flex flex-col">
                  <span className="leading-tight font-medium">{item.nativeLabel}</span>
                  <span className="text-[11px] text-muted-foreground font-normal">{item.name}</span>
                </div>
                {isSelected && <Check className="w-4 h-4 text-primary" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
