import React from 'react';
import { Info, AlertCircle } from 'lucide-react';
import { useLocale } from '../../lib/i18n/locale-provider';

export const EmptyState: React.FC<{
  title: string;
  description?: string;
  icon?: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, icon, actionLabel, onAction }) => {
  return (
    <div className="flex flex-col items-center justify-center p-8 text-center bg-card text-card-foreground border border-dashed border-border rounded-2xl my-4">
      <div className="w-12 h-12 rounded-2xl bg-muted text-muted-foreground flex items-center justify-center mb-3">
        {icon || <Info className="w-6 h-6" />}
      </div>
      <h4 className="text-base font-bold text-foreground">{title}</h4>
      {description && <p className="text-xs text-muted-foreground max-w-sm mt-1">{description}</p>}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 px-4 py-2 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition-all shadow-xs"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};

export const LoadingSkeleton: React.FC<{ count?: number; className?: string }> = ({ count = 3, className = '' }) => {
  return (
    <div className={`space-y-3 ${className}`}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-20 bg-muted/60 animate-pulse rounded-2xl w-full" />
      ))}
    </div>
  );
};

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
}> = ({ title = 'Something went wrong', message, onRetry }) => {
  const { t } = useLocale();

  return (
    <div className="p-6 bg-destructive/10 border border-destructive/30 rounded-2xl text-center space-y-3 my-4">
      <div className="w-10 h-10 rounded-xl bg-destructive/15 text-destructive flex items-center justify-center mx-auto">
        <AlertCircle className="w-5 h-5" />
      </div>
      <div>
        <h4 className="text-sm font-bold text-destructive">{title}</h4>
        <p className="text-xs text-destructive/80 mt-1 max-w-md mx-auto">{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-destructive text-destructive-foreground hover:bg-destructive/90 transition-colors shadow-xs"
        >
          {t('action.retry')}
        </button>
      )}
    </div>
  );
};
