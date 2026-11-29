import React, { useCallback, useRef } from 'react';
import { CustomizationGroup, CustomizationOption } from '../../types/product';
import { useLocale } from '../../lib/i18n/locale-provider';
import { visibleSugarOptions } from '../../lib/cart/sugar-selection';
import { Check } from 'lucide-react';

/**
 * SugarManagementBox renders the authoritative backend sugar customization
 * group as a discrete, single-select option list. It shows exactly the options
 * the server returns (real option_id UUIDs + localized names + real priceDelta)
 * and calls onSelectOption with a real CustomizationOption — it never maps a
 * selection to a numeric percentage, since the backend has no percentage model.
 *
 * The committed selection is owned by the parent (via selectedOptionId); this
 * component only reflects it and emits user intents. Displayed selection and
 * submitted option id are therefore always the same real option.
 */
export interface SugarManagementBoxProps {
  group?: CustomizationGroup;
  selectedOptionId?: string;
  onSelectOption?: (option: CustomizationOption) => void;
  currencyCode?: string;
  className?: string;
}

export const SugarManagementBox: React.FC<SugarManagementBoxProps> = ({
  group,
  selectedOptionId,
  onSelectOption,
  currencyCode = 'USD',
  className = '',
}) => {
  const { resolveText, formatCurrency } = useLocale();
  const containerRef = useRef<HTMLDivElement>(null);

  // Declared before the early return so hook order stays stable across
  // renders where `group` may toggle between defined and undefined.
  const select = useCallback(
    (option: CustomizationOption) => {
      onSelectOption?.(option);
    },
    [onSelectOption],
  );

  if (!group) return null;

  const options = visibleSugarOptions(group);
  const groupLabel = resolveText(group.name);
  const selectedIndex = options.findIndex((o) => o.id === selectedOptionId);

  // Roving-tabindex arrow-key navigation for the radio group (a11y). Moving the
  // highlight also commits the selection, matching native radio behaviour, and
  // focus follows the active option.
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (options.length === 0) return;
    const current = selectedIndex === -1 ? 0 : selectedIndex;
    let next = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      next = (current + 1) % options.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      next = (current - 1 + options.length) % options.length;
    }
    if (next === -1) return;
    event.preventDefault();
    select(options[next]);
    const radios = containerRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    radios?.[next]?.focus();
  };

  return (
    <div
      id="sugar-management-box"
      className={`w-full space-y-2.5 ${className}`}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{groupLabel}</span>
        {group.isRequired && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/15 text-primary font-bold">Required</span>
        )}
      </div>

      {options.length === 0 ? (
        <p className="text-xs text-muted-foreground">No options available.</p>
      ) : (
        <div
          ref={containerRef}
          role="radiogroup"
          aria-label={groupLabel}
          onKeyDown={handleKeyDown}
          className="flex flex-wrap gap-2"
        >
          {options.map((opt, idx) => {
            const checked = opt.id === selectedOptionId;
            // Exactly one tab stop when a selection exists; if none is chosen
            // yet (required group starts empty) the first option is reachable.
            const tabIndex = checked || (selectedIndex === -1 && idx === 0) ? 0 : -1;
            return (
              <button
                key={opt.id}
                id={`sugar-option-${opt.code}`}
                type="button"
                role="radio"
                aria-checked={checked}
                tabIndex={tabIndex}
                onClick={() => select(opt)}
                className={`flex items-center justify-between gap-2 p-3 rounded-xl border text-xs transition-all text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  checked
                    ? 'border-primary bg-primary/15 text-foreground font-bold ring-1 ring-primary'
                    : 'border-border bg-card hover:bg-muted text-foreground/80'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                      checked ? 'border-primary bg-primary text-primary-foreground' : 'border-border'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" />}
                  </span>
                  <span className="leading-snug">{resolveText(opt.name)}</span>
                </div>

                {opt.priceDelta > 0 && (
                  <span className="text-[11px] font-semibold text-primary shrink-0 ml-1">
                    +{formatCurrency(opt.priceDelta, currencyCode)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
