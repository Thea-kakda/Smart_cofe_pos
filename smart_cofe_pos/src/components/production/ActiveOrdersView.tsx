import React, { useState, useEffect, useCallback } from 'react';
import { Order } from '../../types/order';
import { orderApi, receiptApi } from '../../lib/api/api-client';
import { toReceiptFromReprint } from '../../lib/api/adapters';
import { useStore } from '../../contexts/StoreContext';
import { useLocale } from '../../lib/i18n/locale-provider';
import { useToast } from '../../contexts/ToastContext';
import { OrderStatusBadge, OrderPriorityBadge } from '../common/OrderStatusBadge';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { ReceiptModal } from '../pos/ReceiptModal';
import { Receipt } from '../../types/receipt';
import { EmptyState, ErrorState, LoadingSkeleton } from '../common/EmptyState';
import {
  Clock,
  Search,
  RefreshCw,
  Eye,
  XCircle,
  Receipt as ReceiptIcon,
} from 'lucide-react';

export const ActiveOrdersView: React.FC = () => {
  const { activeStore } = useStore();
  const { resolveText, formatCurrency, formatDateTime, t } = useLocale();
  const toast = useToast();

  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedReceipt, setSelectedReceipt] = useState<Receipt | null>(null);

  // Cancel order modal
  const [orderToCancel, setOrderToCancel] = useState<Order | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  // Timeline view modal
  const [orderTimelineModal, setOrderTimelineModal] = useState<Order | null>(null);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await orderApi.listOrders({
        storeId: activeStore.id,
      });
      setOrders(res.data);
      setError(null);
    } catch (err) {
      setOrders([]);
      setError(err instanceof Error ? err.message : 'Unable to load orders.');
    } finally {
      setIsLoading(false);
    }
  }, [activeStore.id]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const handleOpenReceipt = async (orderId: string) => {
    try {
      // The immutable receipt snapshot carries the settled money/tender trail but
      // no line items; the management order detail carries the items. Compose both
      // so the re-print is fully server-sourced and never recomputed client-side.
      const [receiptsRes, detailRes] = await Promise.all([
        receiptApi.getReceipts(orderId),
        orderApi.getManagementOrder(orderId),
      ]);
      const receipts = receiptsRes.data;
      if (receipts.length === 0) {
        setSelectedReceipt(null);
        setError('This order has no settled payment yet, so there is no receipt to re-print.');
        return;
      }
      const issued = receipts.find((r) => r.status === 'ISSUED') ?? receipts[0];
      const receipt = toReceiptFromReprint(detailRes.data, issued, {
        store: activeStore,
        cashierName: '',
      });
      setSelectedReceipt(receipt);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load the receipt.');
    }
  };

  const handleConfirmCancel = async () => {
    if (!orderToCancel) return;
    setIsCancelling(true);
    try {
      // Explicit domain command (POST /management/orders/{id}/cancel). A reason is
      // mandatory server-side; an illegal transition is a 409, an already-cancelled
      // order replays idempotently. There is no generic status PATCH.
      await orderApi.cancelOrder(orderToCancel.id, 'Cancelled by staff from the POS orders log');
      // Confirmed by the backend — announce before the refetch so the toast
      // reflects this action, not a later poll.
      toast.success(t('orders.cancelledSuccess', 'Order cancelled.'));
      setOrderToCancel(null);
      await fetchOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel the order.');
    } finally {
      setIsCancelling(false);
    }
  };

  const filteredOrders = orders.filter((o) => {
    if (selectedStatus !== 'ALL' && o.status !== selectedStatus) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customer.name.toLowerCase().includes(q) ||
        o.cashierName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="p-4 bg-card text-card-foreground rounded-2xl border border-border shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-black text-xl text-foreground">Store Orders Log</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Full history of orders placed, prepared, and completed at {resolveText(activeStore.name)}
          </p>
        </div>

        {/* Filter controls */}
        <div className="flex items-center flex-wrap gap-2">
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order #, guest..."
              className="px-3 py-1.5 pl-8 rounded-xl border border-border text-xs bg-muted/60 text-foreground focus:bg-card focus:outline-none focus:ring-1 focus:ring-ring w-44 sm:w-56"
            />
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-2" />
          </div>

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-border text-xs bg-card font-semibold text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="ALL">All Statuses</option>
            <option value="RECEIVED">Received</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="PREPARING">Preparing</option>
            <option value="READY">Ready</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>

          <button
            type="button"
            onClick={fetchOrders}
            className="p-2 rounded-xl border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Orders Table */}
      {isLoading ? (
        <LoadingSkeleton count={4} />
      ) : error ? (
        <ErrorState title={t('production.ordersLogUnavailable')} message={error} onRetry={fetchOrders} />
      ) : filteredOrders.length === 0 ? (
        <EmptyState
          title="No Orders Found"
          description="There are no orders matching the specified filter criteria."
          icon={<Clock className="w-6 h-6 text-muted-foreground/30" />}
        />
      ) : (
        <div className="bg-card text-card-foreground rounded-2xl border border-border shadow-xs overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-muted/60 border-b border-border text-muted-foreground font-bold uppercase text-[10px] tracking-wider">
                <th className="py-3 px-4">Order #</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Type / Table</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Items</th>
                <th className="py-3 px-4">Total</th>
                <th className="py-3 px-4">Created Time</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredOrders.map((order) => (
                <tr key={order.id} className="hover:bg-muted/40 transition-colors">
                  <td className="py-3 px-4 font-bold text-foreground">
                    <div className="flex items-center gap-1.5">
                      <span>{order.orderNumber}</span>
                      <OrderPriorityBadge priority={order.priority} />
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <OrderStatusBadge status={order.status} size="sm" />
                  </td>
                  <td className="py-3 px-4 font-medium text-foreground/80">
                    {t(`orderType.${order.orderType}`)}
                    {order.tableNumber && <span className="text-primary font-bold"> ({order.tableNumber})</span>}
                  </td>
                  <td className="py-3 px-4 font-semibold text-foreground">{order.customer.name}</td>
                  <td className="py-3 px-4 text-muted-foreground max-w-[200px] truncate">
                    {order.items.map((i) => `${i.quantity}x ${resolveText(i.productName)}`).join(', ')}
                  </td>
                  <td className="py-3 px-4 font-bold text-primary">
                    {formatCurrency(order.totalAmount, order.currencyCode)}
                  </td>
                  <td className="py-3 px-4 text-muted-foreground">{formatDateTime(order.createdAt)}</td>
                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {/* View Receipt */}
                      <button
                        type="button"
                        onClick={() => handleOpenReceipt(order.id)}
                        className="p-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        title="View Thermal Receipt"
                      >
                        <ReceiptIcon className="w-3.5 h-3.5" />
                      </button>

                      {/* View Timeline */}
                      <button
                        type="button"
                        onClick={() => setOrderTimelineModal(order)}
                        className="p-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        title="View Timeline"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>

                      {/* Cancel action */}
                      {order.allowedActions.includes('CANCEL') && (
                        <button
                          type="button"
                          onClick={() => setOrderToCancel(order)}
                          className="p-1.5 rounded-lg border border-destructive/30 text-destructive hover:bg-destructive/10 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                          title="Cancel Order"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Order Timeline Modal */}
      {orderTimelineModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs">
          <div className="w-full max-w-md bg-card text-card-foreground rounded-3xl p-6 shadow-2xl border border-border space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h3 className="font-bold text-base text-foreground">Timeline: {orderTimelineModal.orderNumber}</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Order audit and lifecycle trail</p>
              </div>
              <button
                type="button"
                onClick={() => setOrderTimelineModal(null)}
                className="p-1 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 max-h-72 overflow-y-auto py-2">
              {orderTimelineModal.timeline.map((entry, idx) => (
                <div key={idx} className="flex items-start gap-3 text-xs">
                  <div className="w-2.5 h-2.5 rounded-full bg-primary mt-1 shrink-0" />
                  <div className="flex-1">
                    <div className="flex justify-between">
                      <span className="font-bold text-foreground">{entry.status}</span>
                      <span className="text-[11px] text-muted-foreground">{formatDateTime(entry.timestamp)}</span>
                    </div>
                    {entry.actorName && (
                      <p className="text-[11px] text-muted-foreground">By Staff: {entry.actorName}</p>
                    )}
                    {entry.notes && <p className="text-[11px] text-muted-foreground italic mt-0.5">{entry.notes}</p>}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-border flex justify-end">
              <button
                type="button"
                onClick={() => setOrderTimelineModal(null)}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Order Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(orderToCancel)}
        title="Cancel Order"
        message={`Are you sure you want to cancel order ${orderToCancel?.orderNumber}? This will mark all station preparation items as cancelled.`}
        confirmLabel="Yes, Cancel Order"
        severity="danger"
        isLoading={isCancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setOrderToCancel(null)}
      />

      {/* Thermal Receipt Preview Modal */}
      <ReceiptModal receipt={selectedReceipt} onClose={() => setSelectedReceipt(null)} />
    </div>
  );
};
