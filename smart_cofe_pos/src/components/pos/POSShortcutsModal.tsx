import React from 'react';
import { X, Keyboard, Command, ShoppingBag, CreditCard, Layers, Tag, HelpCircle } from 'lucide-react';
import { useLocale } from '../../lib/i18n/locale-provider';

interface POSShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ShortcutGroup {
  title: string;
  icon: React.ReactNode;
  shortcuts: {
    keys: string[];
    description: string;
  }[];
}

export const POSShortcutsModal: React.FC<POSShortcutsModalProps> = ({ isOpen, onClose }) => {
  const { t } = useLocale();

  if (!isOpen) return null;

  const groups: ShortcutGroup[] = [
    {
      title: 'Navigation & Catalog',
      icon: <Layers className="w-4 h-4 text-primary" />,
      shortcuts: [
        { keys: ['/', 'F2'], description: 'Focus Product Search Bar' },
        { keys: ['1'], description: 'Select "All Products" Category' },
        { keys: ['2', '..', '9'], description: 'Quick jump to Category 1 through 8' },
        { keys: ['Esc'], description: 'Clear search query / Close active modal' },
      ],
    },
    {
      title: 'Cart & Items',
      icon: <ShoppingBag className="w-4 h-4 text-primary" />,
      shortcuts: [
        { keys: ['+'], description: 'Increase quantity of latest cart item' },
        { keys: ['-'], description: 'Decrease quantity of latest cart item' },
        { keys: ['T'], description: 'Toggle Dine-In / Takeaway mode' },
        { keys: ['Shift', 'Del'], description: 'Clear entire cart' },
      ],
    },
    {
      title: 'Checkout & Tender',
      icon: <CreditCard className="w-4 h-4 text-primary" />,
      shortcuts: [
        { keys: ['Space', 'F4'], description: 'Open Payment / Charge Modal' },
        { keys: ['Enter'], description: 'Confirm / Submit active payment transaction' },
        { keys: ['Esc'], description: 'Cancel payment and return to cart' },
      ],
    },
    {
      title: 'System & Assistance',
      icon: <HelpCircle className="w-4 h-4 text-primary" />,
      shortcuts: [
        { keys: ['?', 'F1'], description: 'Open this Keyboard Shortcuts Cheat Sheet' },
      ],
    },
  ];

  return (
    <div
      id="pos-shortcuts-modal"
      className="fixed inset-0 z-50 bg-background/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
    >
      <div className="bg-card text-card-foreground border border-border rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-5 border-b border-border flex items-center justify-between bg-muted/40">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-primary/15 text-primary flex items-center justify-center">
              <Keyboard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-foreground leading-tight">POS Keyboard Shortcuts</h3>
              <p className="text-xs text-muted-foreground">High-speed cashier and barista rapid keys</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {groups.map((grp, idx) => (
              <div key={idx} className="p-4 bg-muted/30 rounded-2xl border border-border/80 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                  {grp.icon}
                  <span>{grp.title}</span>
                </div>

                <div className="space-y-2">
                  {grp.shortcuts.map((sc, sIdx) => (
                    <div key={sIdx} className="flex items-center justify-between text-xs py-1">
                      <span className="text-muted-foreground font-medium pr-2">{sc.description}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {sc.keys.map((k, kIdx) => (
                          <kbd
                            key={kIdx}
                            className="px-2 py-0.5 rounded-lg bg-card border border-border font-mono text-[11px] font-bold text-foreground shadow-2xs"
                          >
                            {k}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Quick tips footer banner */}
          <div className="p-3.5 bg-primary/10 rounded-2xl border border-primary/20 flex items-center gap-3 text-xs text-primary">
            <Command className="w-4 h-4 shrink-0" />
            <span>
              <strong>Pro-tip:</strong> You can hit <kbd className="px-1.5 py-0.5 bg-primary/20 rounded font-mono font-bold">Space</kbd> anytime from the catalog to jump straight into payment without touching the mouse!
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-border bg-muted/20 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold text-xs hover:bg-primary/90 transition-all shadow-xs"
          >
            Got it (Esc)
          </button>
        </div>
      </div>
    </div>
  );
};
