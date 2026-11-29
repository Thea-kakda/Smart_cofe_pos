import React from 'react';
import { useLocale } from '../../lib/i18n/locale-provider';
import { OrderPriorityBadge } from '../common/OrderStatusBadge';
import { StationTicket } from '../../types/production';
import { OrderPriority } from '../../types/order';
import { Clock, CheckCircle2, Flame, MessageSquare } from 'lucide-react';

interface StationOrderCardProps {
  /** A production ticket for THIS station (items are the work the station owns). */
  ticket: StationTicket;
  /** True while a Start/Ready call for the given ticket-item id is in flight. */
  isPending: (ticketItemId: string) => boolean;
  onStart: (ticketItemId: string) => void;
  onReady: (ticketItemId: string) => void;
}

/**
 * Production-ticket card (Checkpoint 13). Renders ONLY the fields the backend
 * production contract guarantees — ticket number, priority, queue time and the
 * station's item lines. It deliberately shows no customer name, table or money:
 * the production endpoints do not return them, and the KDS/BDS must not invent
 * them. Start/Ready drive the real ticket-item endpoints and are disabled while a
 * mutation for that line is in flight (idempotent, single-submission).
 */
export const StationOrderCard: React.FC<StationOrderCardProps> = ({
  ticket,
  isPending,
  onStart,
  onReady,
}) => {
  const { formatTime, t } = useLocale();

  // Elapsed since the ticket entered this station's queue (server queuedAt).
  const elapsedMinutes = Math.max(0, Math.floor((Date.now() - new Date(ticket.queuedAt).getTime()) / 60000));
  const isDelayed = elapsedMinutes >= 10;

  const readyCount = ticket.items.filter((i) => i.status === 'READY').length;
  const allReady = ticket.items.length > 0 && readyCount === ticket.items.length;

  // Defensive: production priority is a server string; only the known badge tiers
  // render a badge, anything else is shown as-is and never blocks the board.
  const priority = ticket.priority as OrderPriority;
  const hasPriorityBadge = ['NORMAL', 'HIGH', 'URGENT'].includes(ticket.priority);

  return (
    <div
      className={`flex flex-col justify-between bg-card text-card-foreground rounded-2xl border transition-all shadow-xs overflow-hidden ${
        isDelayed
          ? 'border-destructive/60 ring-1 ring-destructive/40'
          : ticket.priority === 'URGENT'
            ? 'border-destructive ring-2 ring-destructive/30'
            : 'border-border hover:border-primary/40'
      }`}
    >
      {/* Card Header: ticket identity (no fabricated order metadata) */}
      <div
        className={`p-3.5 border-b flex items-center justify-between gap-2 ${
          isDelayed ? 'bg-destructive/10 border-destructive/20' : 'bg-muted/60 border-border'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-display font-black text-base text-foreground tracking-tight truncate">
            {ticket.ticketNumber}
          </span>
          {hasPriorityBadge ? <OrderPriorityBadge priority={priority} /> : null}
        </div>

        <div
          className={`flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-md shrink-0 ${
            isDelayed ? 'bg-destructive text-destructive-foreground' : 'bg-card border border-border text-muted-foreground'
          }`}
        >
          <Clock className="w-3 h-3" />
          <span>{elapsedMinutes}m</span>
        </div>
      </div>

      {/* Station Item List */}
      <div className="p-3.5 space-y-3 flex-1">
        {ticket.items.map((item) => {
          const isItemReady = item.status === 'READY';
          const isItemPreparing = item.status === 'PREPARING';
          const busy = isPending(item.ticketItemId);

          return (
            <div
              key={item.ticketItemId}
              className={`p-2.5 rounded-xl border transition-all ${
                isItemReady
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                  : isItemPreparing
                    ? 'bg-primary/15 border-primary/30 text-foreground'
                    : 'bg-card border-border text-foreground'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 font-bold text-xs">
                    <span className="px-1.5 py-0.2 rounded bg-muted text-foreground text-[11px] shrink-0">
                      {item.quantity}x
                    </span>
                    <span className={`truncate ${isItemReady ? 'line-through opacity-70' : ''}`}>
                      {item.productName}
                    </span>
                  </div>

                  {item.customizationSummary && (
                    <p className="flex flex-wrap gap-1 mt-1 pl-6 text-[10px] text-muted-foreground">
                      <span className="px-1.5 py-0.5 rounded-md border border-border bg-card/80">
                        {item.customizationSummary}
                      </span>
                    </p>
                  )}
                </div>

                {/* Item Action Buttons — real ticket-item mutations */}
                <div className="flex items-center gap-1 shrink-0">
                  {item.status === 'PENDING' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onStart(item.ticketItemId)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary text-primary-foreground text-[11px] font-bold hover:bg-primary/90 shadow-2xs active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Flame className="w-3 h-3" />
                      <span>{t('production.start')}</span>
                    </button>
                  )}

                  {item.status === 'PREPARING' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onReady(item.ticketItemId)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-2xs active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{busy ? t('production.saving') : t('production.ready')}</span>
                    </button>
                  )}

                  {isItemReady && (
                    <span className="p-1 text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-5 h-5" />
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer: queue time + station completion state (no order-level action) */}
      <div className="p-3 bg-muted/60 border-t border-border flex items-center justify-between">
        <span className="text-[10px] text-muted-foreground font-mono flex items-center gap-1">
          <MessageSquare className="w-3 h-3 opacity-60" />
          Queued {formatTime(ticket.queuedAt)}
        </span>

        {allReady ? (
          <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
            <CheckCircle2 className="w-4 h-4" />
            <span>{t('production.stationItemsDone')}</span>
          </div>
        ) : (
          <span className="text-[10px] text-muted-foreground font-semibold">
            {readyCount}/{ticket.items.length} {t('production.readySuffix')}
          </span>
        )}
      </div>
    </div>
  );
};
