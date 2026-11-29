import React from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';
import { useTheme, ThemePreference } from '../../contexts/ThemeContext';

interface ThemeSwitcherProps {
  variant?: 'header' | 'segmented' | 'dropdown';
  className?: string;
}

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({ variant = 'segmented', className = '' }) => {
  const { theme, setTheme } = useTheme();

  const options: Array<{ value: ThemePreference; label: string; icon: React.ReactNode }> = [
    {
      value: 'light',
      label: 'Light',
      icon: <Sun className="w-4 h-4" aria-hidden="true" />,
    },
    {
      value: 'dark',
      label: 'Dark',
      icon: <Moon className="w-4 h-4" aria-hidden="true" />,
    },
    {
      value: 'system',
      label: 'System',
      icon: <Monitor className="w-4 h-4" aria-hidden="true" />,
    },
  ];

  if (variant === 'header') {
    return (
      <div
        className={`flex items-center p-1 rounded-xl bg-muted/60 border border-border ${className}`}
        role="radiogroup"
        aria-label="Theme selection"
      >
        {options.map((opt) => {
          const isSelected = theme === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={`${opt.label} theme`}
              onClick={() => setTheme(opt.value)}
              className={`p-1.5 rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isSelected
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground hover:bg-background/50'
              }`}
              title={`${opt.label} Mode`}
            >
              {opt.icon}
            </button>
          );
        })}
      </div>
    );
  }

  // Segmented full mode (for settings/profile)
  return (
    <div
      className={`grid grid-cols-3 gap-2 p-1.5 bg-muted/50 rounded-2xl border border-border ${className}`}
      role="radiogroup"
      aria-label="Theme selection"
    >
      {options.map((opt) => {
        const isSelected = theme === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={isSelected}
            aria-label={`${opt.label} theme`}
            onClick={() => setTheme(opt.value)}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              isSelected
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground hover:bg-card/60'
            }`}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
};
