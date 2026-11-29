import React, { useState, useRef, useEffect } from 'react';

export interface TooltipProps {
  title: string;
  description: string;
  badge?: string;
  shortcut?: string;
  side?: 'top' | 'bottom';
  align?: 'center' | 'end' | 'start';
  children: React.ReactNode;
  className?: string;
}

export const DescriptiveTooltip: React.FC<TooltipProps> = ({
  title,
  description,
  badge,
  shortcut,
  side = 'bottom',
  align = 'center',
  children,
  className = '',
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const triggerRef = useRef<HTMLDivElement>(null);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  const show = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => setIsVisible(true), 120);
  };

  const hide = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => setIsVisible(false), 80);
  };

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const positionClasses =
    side === 'bottom'
      ? 'top-full mt-2'
      : 'bottom-full mb-2';

  const alignClasses =
    align === 'end'
      ? 'right-0'
      : align === 'start'
      ? 'left-0'
      : 'left-1/2 -translate-x-1/2';

  return (
    <div
      ref={triggerRef}
      className={`relative inline-flex ${className}`}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}

      {isVisible && (
        <div
          role="tooltip"
          className={`absolute z-50 pointer-events-none w-64 p-3 rounded-xl bg-popover/95 text-popover-foreground border border-border/80 shadow-lg backdrop-blur-md transition-all duration-150 animate-in fade-in-0 zoom-in-95 ${positionClasses} ${alignClasses}`}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-foreground leading-none">{title}</span>
              {badge && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold font-mono bg-primary/15 text-primary border border-primary/20 leading-none">
                  {badge}
                </span>
              )}
            </div>
            {shortcut && (
              <span className="text-[10px] text-muted-foreground font-mono bg-muted px-1.5 py-0.5 rounded border border-border/50">
                {shortcut}
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            {description}
          </p>

          {/* Micro arrow indicator */}
          <div
            className={`absolute w-2 h-2 rotate-45 bg-popover border-border/80 ${
              side === 'bottom'
                ? '-top-1 border-t border-l'
                : '-bottom-1 border-b border-r'
            } ${
              align === 'end'
                ? 'right-4'
                : align === 'start'
                ? 'left-4'
                : 'left-1/2 -translate-x-1/2'
            }`}
          />
        </div>
      )}
    </div>
  );
};
