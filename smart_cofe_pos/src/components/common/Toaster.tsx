/**
 * Floating toast viewport rendered once near the app root. Uses the POS design
 * system's semantic tokens (card / foreground / muted-foreground / destructive)
 * and lucide icons so it matches ConfirmDialog and the rest of the terminal.
 *
 * Position: bottom-right, stacked newest-last, each individually dismissible.
 * aria-live="polite" announces successes/information; errors use role="alert"
 * (assertive) so screen readers interrupt.
 */
import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { ToastKind } from '../../lib/toast';

const TONE: Record<ToastKind, { icon: React.ComponentType<{ className?: string }>; ring: string; fg: string }> = {
  success: { icon: CheckCircle2, ring: 'border-emerald-500/40', fg: 'text-emerald-600 dark:text-emerald-400' },
  info: { icon: Info, ring: 'border-border', fg: 'text-primary' },
  warning: { icon: AlertTriangle, ring: 'border-amber-500/40', fg: 'text-amber-600 dark:text-amber-400' },
  error: { icon: XCircle, ring: 'border-destructive/50', fg: 'text-destructive' },
};

export const Toaster: React.FC = () => {
  const { toasts, dismiss } = useToast();
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2"
      aria-live="polite"
      aria-relevant="additions"
    >
      {toasts.map((toast) => {
        const tone = TONE[toast.kind];
        const Icon = tone.icon;
        const assertive = toast.kind === 'error';
        return (
          <div
            key={toast.id}
            role={assertive ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start gap-3 rounded-2xl border bg-card text-card-foreground px-4 py-3 shadow-lg animate-in fade-in slide-in-from-bottom-2 duration-200 ${tone.ring}`}
          >
            <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${tone.fg}`} />
            <p className="flex-1 text-sm font-medium leading-snug text-foreground">{toast.message}</p>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
