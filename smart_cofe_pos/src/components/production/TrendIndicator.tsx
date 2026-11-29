import React from 'react';
import { ArrowUpRight, ArrowDownRight, Minus } from 'lucide-react';

export interface TrendIndicatorProps {
  percentage: number;
  label?: string;
  invertColors?: boolean;
  size?: 'xs' | 'sm';
  className?: string;
}

export const TrendIndicator: React.FC<TrendIndicatorProps> = ({
  percentage,
  label = 'vs yesterday',
  invertColors = false,
  size = 'sm',
  className = '',
}) => {
  const isZero = Math.abs(percentage) < 0.05;
  const isGood = invertColors ? percentage < 0 : percentage > 0;

  const sign = percentage > 0 ? '+' : '';
  const formattedPercentage = isZero ? '0.0%' : `${sign}${percentage.toFixed(1)}%`;

  const colorClasses = isZero
    ? 'text-muted-foreground bg-muted/60 border-border/60'
    : isGood
    ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/20'
    : 'text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/20';

  const iconClasses = size === 'xs' ? 'w-2.5 h-2.5 shrink-0' : 'w-3 h-3 shrink-0';
  const textClasses = size === 'xs' ? 'text-[10px]' : 'text-[11px]';

  return (
    <div className={`inline-flex items-center gap-1.5 flex-wrap ${className}`}>
      <span
        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md font-bold font-mono border transition-colors ${textClasses} ${colorClasses}`}
      >
        {isZero ? (
          <Minus className={iconClasses} />
        ) : percentage > 0 ? (
          <ArrowUpRight className={iconClasses} />
        ) : (
          <ArrowDownRight className={iconClasses} />
        )}
        <span>{formattedPercentage}</span>
      </span>
      {label && (
        <span className={`text-muted-foreground font-medium whitespace-nowrap ${textClasses}`}>
          {label}
        </span>
      )}
    </div>
  );
};
