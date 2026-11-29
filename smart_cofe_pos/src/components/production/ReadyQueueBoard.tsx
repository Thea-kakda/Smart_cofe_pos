import React, { useState, useEffect, useCallback } from 'react';
import { Order } from '../../types/order';
import { orderApi } from '../../lib/api/api-client';
import { useStore } from '../../contexts/StoreContext';
import { useLocale } from '../../lib/i18n/locale-provider';
import { useToast } from '../../contexts/ToastContext';
import { CheckCircle2, CheckCheck } from 'lucide-react';
import { EmptyState, ErrorState, LoadingSkeleton } from '../common/EmptyState';

export const ReadyQueueBoard: React.FC = () => {
  const { activeStore } = useStore();
  const { resolveText, t } = useLocale();
  const toast = useToast();

  const [readyOrders, setReadyOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchReadyOrders = useCallback(async () => {
    try {
      const res = await orderApi.listOrders({
        storeId: activeStore.id,
        status: 'READY',
      });
      setReadyOrders(res.data);
      setError(null);
    } catch (err) {
      setReadyOrders([]);
      setError(err instanceof Error ? err.message : 'Unable to load the ready queue.');
    } finally {
      setIsLoading(false);
    }
  }, [activeStore.id]);

  useEffect(() => {
    fetchReadyOrders();
  }, [fetchReadyOrders]);

  const handleCompleteOrder = async (orderId: string) => {
    try {
      // Explicit domain command (POST /management/orders/{id}/complete): handover
      // of a READY order. Already-completed orders replay idempotently; an illegal
      // transition (not yet READY) is a 409. No generic status PATCH exists.
      await orderApi.completeOrder(orderId);
      // Confirm the handover only after the awaited command succeeded.
      toast.success(t('production.completedSuccess', 'Order marked as completed.'));
      await fetchReadyOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete the order.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="p-4 bg-card text-card-foreground rounded-2xl border border-border shadow-xs flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 rounded-xl">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display font-black text-xl text-foreground">Ready for Pickup & Delivery</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Call customer order number or deliver directly to dining table
            </p>
          </div>
        </div>

        <span className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-full text-xs font-bold shadow-xs">
          {readyOrders.length} Ready at Counter
        </span>
      </div>

      {isLoading ? (
        <LoadingSkeleton count={2} />
      ) : error ? (
        <ErrorState title={t('production.readyUnavailable')} message={error} onRetry={fetchReadyOrders} />
      ) : readyOrders.length === 0 ? (
        <EmptyState
          title="No Orders Currently Awaiting Pickup"
          description="All prepared drinks and food have been successfully delivered to guests."
          icon={<CheckCheck className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {readyOrders.map((order) => {
            const readyElapsedMin = Math.floor((Date.now() - new Date(order.readyAt || order.createdAt).getTime()) / 60000);

            return (
              <div
                key={order.id}
                className="bg-card text-card-foreground rounded-2xl border-2 border-emerald-500/80 shadow-md p-5 flex flex-col justify-between space-y-4 hover:shadow-lg transition-all"
              >
                {/* Large Order Number Callout */}
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-emerald-600 dark:text-emerald-400 tracking-wider block">
                      Order Number
                    </span>
                    <h3 className="text-3xl font-black text-foreground font-display tracking-tight mt-0.5">
                      {order.orderNumber}
                    </h3>
                  </div>

                  <div className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold border border-emerald-500/30">
                    Ready {readyElapsedMin}m ago
                  </div>
                </div>

                {/* Customer / Table detail */}
                <div className="p-3 bg-muted/50 rounded-xl space-y-1 text-xs">
                  <div className="flex justify-between font-semibold">
                    <span className="text-muted-foreground">Guest:</span>
                    <span className="text-foreground">{order.customer.name}</span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span className="text-muted-foreground">Mode:</span>
                    <span className="text-primary font-bold">
                      {t(`orderType.${order.orderType}`)} {order.tableNumber && `(${order.tableNumber})`}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>Items Count:</span>
                    <span>{order.items.reduce((sum, i) => sum + i.quantity, 0)} items</span>
                  </div>
                </div>

                {/* Items Summary list */}
                <div className="space-y-1 text-xs text-foreground/80 flex-1">
                  {order.items.map((it, idx) => (
                    <div key={idx} className="flex items-center gap-1.5 truncate">
                      <span className="font-bold text-foreground">{it.quantity}x</span>
                      <span className="truncate">{resolveText(it.productName)}</span>
                    </div>
                  ))}
                </div>

                {/* Mark Delivered / Picked Up Button */}
                <button
                  type="button"
                  onClick={() => handleCompleteOrder(order.id)}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs active:scale-95 transition-all flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <CheckCheck className="w-4 h-4" />
                  <span>{t('production.complete')}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
