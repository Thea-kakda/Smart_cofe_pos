import React, { useState } from 'react';
import { useStore } from '../../contexts/StoreContext';
import { useLocale } from '../../lib/i18n/locale-provider';
import { useProductionQueue } from '../../hooks/useProductionQueue';
import { StationOrderCard } from './StationOrderCard';
import { RealtimeConnectionBadge } from '../common/RealtimeConnectionBadge';
import { EmptyState, ErrorState, LoadingSkeleton } from '../common/EmptyState';
import { Coffee, Utensils, Cake, RefreshCw, Search } from 'lucide-react';

interface StationQueueViewProps {
  /**
   * The production station TYPE this board displays (BARISTA / KITCHEN / BAKERY).
   * The branch-unique station CODE and name are discovered from the server —
   * never assumed here (Checkpoint 13).
   */
  stationType: 'BARISTA' | 'KITCHEN' | 'BAKERY';
}

export const StationQueueView: React.FC<StationQueueViewProps> = ({ stationType }) => {
  const { activeStore } = useStore();
  const { t } = useLocale();

  const { tickets, station, isLoading, error, isPending, startItem, readyItem, refetch } = useProductionQueue(
    activeStore.id,
    stationType,
  );

  const [filterMode, setFilterMode] = useState<'ALL' | 'WAITING' | 'PREPARING'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const getStationInfo = () => {
    switch (stationType) {
      case 'BARISTA':
        return { icon: <Coffee className="w-6 h-6 text-primary" />, desc: t('station.desc.BARISTA') };
      case 'BAKERY':
        return { icon: <Cake className="w-6 h-6 text-rose-500" />, desc: t('station.desc.BAKERY') };
      case 'KITCHEN':
      default:
        return { icon: <Utensils className="w-6 h-6 text-orange-500" />, desc: t('station.desc.KITCHEN') };
    }
  };

  const info = getStationInfo();
  // Station title comes from the server (real name); fall back to the localized
  // type label only until discovery resolves.
  const stationTitle = station?.stationName || t(`station.${stationType}`);

  const hasPending = (n: (typeof tickets)[number]) => n.items.some((i) => i.status === 'PENDING');
  const hasPreparing = (n: (typeof tickets)[number]) => n.items.some((i) => i.status === 'PREPARING');

  const filteredTickets = tickets.filter((ticket) => {
    if (filterMode === 'WAITING' && !hasPending(ticket)) return false;
    if (filterMode === 'PREPARING' && !hasPreparing(ticket)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        ticket.ticketNumber.toLowerCase().includes(q) ||
        ticket.items.some((i) => i.productName.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const waitingCount = tickets.filter(hasPending).length;
  const preparingCount = tickets.filter(hasPreparing).length;

  return (
    <div className="space-y-4">
      {/* Top Station Header Bar */}
      <div className="p-4 bg-card text-card-foreground rounded-2xl border border-border shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-muted rounded-2xl border border-border">{info.icon}</div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display font-black text-xl text-foreground">{stationTitle} Queue</h2>
              {station?.stationCode && (
                <span className="px-2 py-0.5 rounded-md bg-muted border border-border text-[11px] font-mono text-muted-foreground">
                  {station.stationCode}
                </span>
              )}
              <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-xs font-bold">
                {tickets.length} active
              </span>
              <RealtimeConnectionBadge />
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">{info.desc}</p>
          </div>
        </div>

        {/* Action Controls & Filters */}
        <div className="flex items-center flex-wrap gap-2">
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('production.searchPlaceholder')}
              className="px-3 py-1.5 pl-8 rounded-xl border border-border text-xs bg-muted/60 text-foreground focus:bg-card focus:outline-none focus:ring-1 focus:ring-ring w-36 sm:w-48"
            />
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-2" />
          </div>

          <div className="flex bg-muted p-1 rounded-xl border border-border text-xs font-semibold">
            <button
              type="button"
              onClick={() => setFilterMode('ALL')}
              className={`px-3 py-1 rounded-lg transition-all ${
                filterMode === 'ALL'
                  ? 'bg-primary text-primary-foreground font-bold shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t('production.filterAll')} ({tickets.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('WAITING')}
              className={`px-3 py-1 rounded-lg transition-all ${
                filterMode === 'WAITING'
                  ? 'bg-primary text-primary-foreground font-bold shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t('production.filterWaiting')} ({waitingCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('PREPARING')}
              className={`px-3 py-1 rounded-lg transition-all ${
                filterMode === 'PREPARING'
                  ? 'bg-primary text-primary-foreground font-bold shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t('production.filterPreparing')} ({preparingCount})
            </button>
          </div>

          <button
            type="button"
            onClick={refetch}
            className="p-2 rounded-xl border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title={t('production.refresh')}
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* A station that this branch has not configured is a real, surfaced gap. */}
      {error && tickets.length === 0 && !isLoading ? (
        <ErrorState title={t('production.queueUnavailable')} message={error} onRetry={refetch} />
      ) : isLoading ? (
        <LoadingSkeleton count={3} />
      ) : filteredTickets.length === 0 ? (
        <EmptyState
          title={t('production.emptyQueue')}
          description={t('production.emptyQueueDesc')}
          icon={info.icon}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          {filteredTickets.map((ticket) => (
            <StationOrderCard
              key={ticket.ticketId}
              ticket={ticket}
              isPending={isPending}
              onStart={startItem}
              onReady={readyItem}
            />
          ))}
        </div>
      )}
    </div>
  );
};
