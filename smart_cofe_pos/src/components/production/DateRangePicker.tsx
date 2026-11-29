import React, { useState, useEffect } from 'react';
import { Calendar, RotateCcw, Check, ChevronDown, SlidersHorizontal } from 'lucide-react';

export type DateRangePreset = '7d' | '14d' | '30d' | 'this_month' | 'custom';

export interface DateRange {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  preset: DateRangePreset;
  label: string;
}

export function formatReadableDate(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  const date = new Date(year, month, day);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: year !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export function getPresetDateRange(preset: DateRangePreset, baseDate = new Date()): DateRange {
  const endDate = baseDate.toISOString().split('T')[0];
  const d = new Date(baseDate);

  if (preset === '7d') {
    d.setDate(d.getDate() - 6);
    return {
      startDate: d.toISOString().split('T')[0],
      endDate,
      preset: '7d',
      label: 'Last 7 Days',
    };
  }
  if (preset === '14d') {
    d.setDate(d.getDate() - 13);
    return {
      startDate: d.toISOString().split('T')[0],
      endDate,
      preset: '14d',
      label: 'Last 14 Days',
    };
  }
  if (preset === '30d') {
    d.setDate(d.getDate() - 29);
    return {
      startDate: d.toISOString().split('T')[0],
      endDate,
      preset: '30d',
      label: 'Last 30 Days',
    };
  }
  if (preset === 'this_month') {
    const firstDay = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1);
    return {
      startDate: firstDay.toISOString().split('T')[0],
      endDate,
      preset: 'this_month',
      label: 'This Month',
    };
  }

  return {
    startDate: d.toISOString().split('T')[0],
    endDate,
    preset: 'custom',
    label: 'Custom Range',
  };
}

interface DateRangePickerProps {
  value: DateRange;
  onChange: (newRange: DateRange) => void;
  minDate?: string;
  maxDate?: string;
  className?: string;
}

export const DateRangePicker: React.FC<DateRangePickerProps> = ({
  value,
  onChange,
  minDate,
  maxDate,
  className = '',
}) => {
  const todayStr = new Date().toISOString().split('T')[0];
  const effectiveMaxDate = maxDate || todayStr;

  const [isCustomExpanded, setIsCustomExpanded] = useState<boolean>(value.preset === 'custom');
  const [customStart, setCustomStart] = useState<string>(value.startDate);
  const [customEnd, setCustomEnd] = useState<string>(value.endDate);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Sync internal custom inputs if value changes externally
  useEffect(() => {
    setCustomStart(value.startDate);
    setCustomEnd(value.endDate);
    setIsCustomExpanded(value.preset === 'custom');
  }, [value.startDate, value.endDate, value.preset]);

  const handleSelectPreset = (preset: DateRangePreset) => {
    setValidationError(null);
    if (preset === 'custom') {
      setIsCustomExpanded(true);
      return;
    }

    setIsCustomExpanded(false);
    const newRange = getPresetDateRange(preset);
    onChange(newRange);
  };

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customStart || !customEnd) {
      setValidationError('Please select both start and end dates.');
      return;
    }
    if (customStart > customEnd) {
      setValidationError('Start date must be before or equal to end date.');
      return;
    }

    setValidationError(null);
    const label = `${formatReadableDate(customStart)} – ${formatReadableDate(customEnd)}`;
    onChange({
      startDate: customStart,
      endDate: customEnd,
      preset: 'custom',
      label,
    });
  };

  const handleResetToDefault = () => {
    setValidationError(null);
    setIsCustomExpanded(false);
    onChange(getPresetDateRange('7d'));
  };

  // Calculate days in active range for badge display
  const activeDaysCount = Math.max(
    1,
    Math.round(
      (new Date(value.endDate).getTime() - new Date(value.startDate).getTime()) /
        (1000 * 60 * 60 * 24)
    ) + 1
  );

  return (
    <div
      id="production-date-range-picker"
      className={`bg-card text-card-foreground rounded-2xl border border-border p-3 sm:p-4 shadow-2xs space-y-3 ${className}`}
    >
      {/* Top Header & Presets Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Active Range Summary */}
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Calendar className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-foreground">Date Period</span>
              <span className="px-2 py-0.5 rounded-md bg-muted text-[11px] font-semibold text-muted-foreground">
                {activeDaysCount} {activeDaysCount === 1 ? 'day' : 'days'}
              </span>
            </div>
            <p className="text-xs text-muted-foreground font-mono">
              {formatReadableDate(value.startDate)} &ndash; {formatReadableDate(value.endDate)}
            </p>
          </div>
        </div>

        {/* Preset Selector Buttons */}
        <div className="flex items-center flex-wrap gap-1.5 bg-muted/60 p-1 rounded-xl border border-border/80">
          <button
            type="button"
            id="preset-range-7d-btn"
            onClick={() => handleSelectPreset('7d')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              value.preset === '7d' && !isCustomExpanded
                ? 'bg-card text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Last 7D
          </button>

          <button
            type="button"
            id="preset-range-14d-btn"
            onClick={() => handleSelectPreset('14d')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              value.preset === '14d' && !isCustomExpanded
                ? 'bg-card text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Last 14D
          </button>

          <button
            type="button"
            id="preset-range-30d-btn"
            onClick={() => handleSelectPreset('30d')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              value.preset === '30d' && !isCustomExpanded
                ? 'bg-card text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Last 30D
          </button>

          <button
            type="button"
            id="preset-range-this-month-btn"
            onClick={() => handleSelectPreset('this_month')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              value.preset === 'this_month' && !isCustomExpanded
                ? 'bg-card text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            This Month
          </button>

          <button
            type="button"
            id="preset-range-custom-toggle-btn"
            onClick={() => setIsCustomExpanded((prev) => !prev)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
              isCustomExpanded || value.preset === 'custom'
                ? 'bg-primary text-primary-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>Custom</span>
            <ChevronDown
              className={`w-3 h-3 transition-transform ${isCustomExpanded ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Expandable Custom Range Input Drawer */}
      {isCustomExpanded && (
        <form
          id="custom-date-range-form"
          onSubmit={handleApplyCustom}
          className="pt-3 border-t border-border/60 flex flex-col sm:flex-row sm:items-end justify-between gap-3 bg-muted/20 p-3 rounded-xl"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
            {/* Start Date */}
            <div className="space-y-1">
              <label
                htmlFor="custom-start-date-input"
                className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider"
              >
                Start Date
              </label>
              <input
                type="date"
                id="custom-start-date-input"
                value={customStart}
                min={minDate}
                max={customEnd || effectiveMaxDate}
                onChange={(e) => {
                  setCustomStart(e.target.value);
                  setValidationError(null);
                }}
                className="w-full px-3 py-1.5 rounded-lg bg-background text-foreground border border-input text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>

            {/* End Date */}
            <div className="space-y-1">
              <label
                htmlFor="custom-end-date-input"
                className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider"
              >
                End Date
              </label>
              <input
                type="date"
                id="custom-end-date-input"
                value={customEnd}
                min={customStart || minDate}
                max={effectiveMaxDate}
                onChange={(e) => {
                  setCustomEnd(e.target.value);
                  setValidationError(null);
                }}
                className="w-full px-3 py-1.5 rounded-lg bg-background text-foreground border border-input text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
            <button
              type="submit"
              id="apply-custom-range-btn"
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold shadow-2xs transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Apply</span>
            </button>

            <button
              type="button"
              id="reset-date-range-btn"
              onClick={handleResetToDefault}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted hover:bg-muted/80 text-foreground text-xs font-semibold border border-border transition-colors"
              title="Reset to Last 7 Days"
            >
              <RotateCcw className="w-3 h-3 text-muted-foreground" />
              <span>Reset</span>
            </button>
          </div>
        </form>
      )}

      {/* Validation Alert */}
      {validationError && (
        <div className="text-xs text-destructive font-medium px-1">
          {validationError}
        </div>
      )}
    </div>
  );
};
