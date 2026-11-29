import React, { useState, useRef, useEffect } from 'react';
import { Store as StoreIcon, Check, ChevronDown } from 'lucide-react';
import { useStore } from '../../contexts/StoreContext';
import { useLocale } from '../../lib/i18n/locale-provider';

export const ActiveStoreSelector: React.FC = () => {
  const { activeStore, stores, switchStore, isMultiStoreUser } = useStore();
  const { resolveText } = useLocale();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOpen]);

  const activeStoreName = resolveText(activeStore.name);

  if (!isMultiStoreUser || stores.length <= 1) {
    return (
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-muted text-foreground text-xs font-medium border border-border">
        <StoreIcon className="w-3.5 h-3.5 text-primary" />
        <span className="font-semibold truncate max-w-[180px] sm:max-w-[240px]">{activeStoreName}</span>
      </div>
    );
  }

  return (
    <div className="relative inline-block" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-medium transition-all shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Switch store"
      >
        <StoreIcon className="w-3.5 h-3.5 text-primary" />
        <span className="font-semibold truncate max-w-[150px] sm:max-w-[200px]">{activeStoreName}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div className="absolute left-0 mt-1.5 w-72 rounded-2xl bg-popover text-popover-foreground border border-border shadow-xl py-1.5 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="px-3 py-1.5 border-b border-border mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Assigned Stores
            </span>
          </div>
          {stores.map((store) => {
            const isSelected = store.id === activeStore.id;
            const name = resolveText(store.name);
            const address = resolveText(store.address);

            return (
              <button
                key={store.id}
                type="button"
                onClick={() => {
                  switchStore(store.id);
                  setIsOpen(false);
                }}
                className={`w-full px-3 py-2 text-left flex items-center justify-between text-xs transition-colors ${
                  isSelected ? 'bg-primary/15 text-foreground font-semibold' : 'text-foreground/80 hover:bg-muted'
                }`}
              >
                <div className="flex flex-col pr-2">
                  <span className="leading-tight font-medium">{name}</span>
                  <span className="text-[10px] text-muted-foreground truncate mt-0.5">{address}</span>
                </div>
                {isSelected && <Check className="w-4 h-4 text-primary shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
