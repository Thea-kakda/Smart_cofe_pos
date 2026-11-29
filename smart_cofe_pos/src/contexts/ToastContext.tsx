/**
 * Lightweight, dependency-free toast feedback for the POS terminal.
 *
 * POS mutations previously only wrote to console.error, so staff got no visible
 * confirmation (and failures looked like silent success once modals closed).
 * This provider supplies transient success/error/warning/info feedback with:
 *  - correct timing: callers fire a toast only AFTER the awaited API call
 *    resolved (or rejected) — never when a modal merely closes;
 *  - no duplicates: identical (kind, message) toasts collapse (lib/toast);
 *  - strict auto-dismiss with timer cleanup, no window.alert anywhere.
 */
import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef,
} from 'react';
import {
  Toast, ToastKind, DEFAULT_DURATION, pushToast, removeToast, clearToasts,
} from '../lib/toast';

interface ToastContextType {
  toasts: Toast[];
  /** Push a success toast (call only after the awaited API call resolved). */
  success: (message: string, duration?: number) => void;
  error: (message: string, duration?: number) => void;
  warning: (message: string, duration?: number) => void;
  info: (message: string, duration?: number) => void;
  dismiss: (id: string) => void;
  clear: () => void;
}

const ToastContext = createContext<ToastContextType | null>(null);

type ToastAction =
  | { type: 'push'; toast: Toast }
  | { type: 'remove'; id: string }
  | { type: 'clear' };

function toastReducer(state: Toast[], action: ToastAction): Toast[] {
  switch (action.type) {
    case 'push':
      return pushToast(state, action.toast);
    case 'remove':
      return removeToast(state, action.id);
    case 'clear':
      return clearToasts();
    default:
      return state;
  }
}

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, dispatch] = useReducer(toastReducer, []);
  const idRef = useRef(0);
  // One timer per toast so dismissing/evicting never leaves stray callbacks.
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismiss = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    dispatch({ type: 'remove', id });
  }, []);

  const push = useCallback((kind: ToastKind, message: string, duration?: number) => {
    const trimmed = message.trim();
    if (!trimmed) return;
    const id = `t${Date.now()}_${++idRef.current}`;
    const ms = duration ?? DEFAULT_DURATION[kind];
    dispatch({ type: 'push', toast: { id, kind, message: trimmed, duration: ms } });
    if (ms > 0) {
      timersRef.current.set(id, window.setTimeout(() => dismiss(id), ms));
    }
  }, [dismiss]);

  // Never fire a timer after unmount (StrictMode remounts in dev).
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, []);

  const value = useMemo<ToastContextType>(() => ({
    toasts,
    success: (m, d) => push('success', m, d),
    error: (m, d) => push('error', m, d),
    warning: (m, d) => push('warning', m, d),
    info: (m, d) => push('info', m, d),
    dismiss,
    clear: () => dispatch({ type: 'clear' }),
  }), [toasts, push, dismiss]);

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
};

/** Throws when used outside ToastProvider — silent no-ops hide wiring bugs. */
export const useToast = (): ToastContextType => {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
};
