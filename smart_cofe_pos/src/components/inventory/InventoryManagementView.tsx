import React, { useState, useEffect, useCallback } from 'react';
import { InventoryBalance, InventoryMovementType } from '../../types/inventory';
import { inventoryApi } from '../../lib/api/api-client';
import { ApiError } from '../../lib/api/http';
import { useStore } from '../../contexts/StoreContext';
import { useLocale } from '../../lib/i18n/locale-provider';
import { useToast } from '../../contexts/ToastContext';
import { EmptyState, LoadingSkeleton } from '../common/EmptyState';
import {
  Boxes,
  AlertTriangle,
  Plus,
  Minus,
  Search,
  RefreshCw,
  CheckCircle2,
} from 'lucide-react';

export const InventoryManagementView: React.FC = () => {
  const { activeStore } = useStore();
  const { resolveText, formatDateTime, t } = useLocale();
  const toast = useToast();

  const [inventory, setInventory] = useState<InventoryBalance[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Stock Adjustment Modal
  const [adjustItem, setAdjustItem] = useState<InventoryBalance | null>(null);
  const [movementType, setMovementType] = useState<InventoryMovementType>('STOCK_IN');
  const [quantityDelta, setQuantityDelta] = useState<number>(10);
  const [reason, setReason] = useState<string>('Stock shipment delivery');
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Set once after a failed attempt so a background poll cannot clear it.
  const [loadFailed, setLoadFailed] = useState(false);

  const fetchInventory = useCallback(async () => {
    try {
      const res = await inventoryApi.list(activeStore.id);
      setInventory(res.data);
      setLoadFailed(false);
    } catch (err) {
      console.error('Failed to load inventory', err);
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, [activeStore.id]);

  useEffect(() => {
    fetchInventory();
    // Real balances are polled; there is no mock event stream in the production
    // build and inventory has no dedicated realtime channel.
    const poll = window.setInterval(() => void fetchInventory(), 30_000);
    return () => window.clearInterval(poll);
  }, [fetchInventory]);

  const handleOpenAdjust = (item: InventoryBalance, type: InventoryMovementType) => {
    setAdjustItem(item);
    setMovementType(type);
    setQuantityDelta(type === 'STOCK_IN' ? 20 : 1);
    setReason(type === 'STOCK_IN' ? 'Supplier batch delivery' : 'Damaged / expired disposal');
  };

  const handleSubmitAdjustment = async () => {
    if (!adjustItem || quantityDelta <= 0) return;
    setIsSubmitting(true);
    try {
      await inventoryApi.recordTransaction({
        storeId: activeStore.id,
        ingredientId: adjustItem.id,
        type: movementType,
        quantityDelta,
        reason,
      });
      // Success is announced only now that the awaited call has confirmed it.
      toast.success(t('inventory.adjustSuccess', 'Stock adjustment recorded'));
      setAdjustItem(null);
      await fetchInventory();
    } catch (err) {
      console.error('Failed to adjust inventory', err);
      // The modal stays open with the entered values so the cashier can retry.
      const net = err instanceof ApiError && err.isNetworkError;
      toast.error(net
        ? t('error.network', 'Network error — please check the connection and retry.')
        : t('inventory.adjustFailed', 'Stock adjustment failed. Please try again.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredInventory = inventory.filter((item) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return item.sku.toLowerCase().includes(q) || resolveText(item.productName).toLowerCase().includes(q);
    }
    return true;
  });

  const lowStockCount = inventory.filter((i) => i.isLowStock).length;

  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="p-4 bg-card text-card-foreground rounded-2xl border border-border shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-primary/15 text-primary rounded-2xl">
            <Boxes className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display font-black text-xl text-foreground">Store Inventory & Stock</h2>
              {lowStockCount > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-destructive/15 text-destructive text-xs font-bold flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {lowStockCount} Low Stock SKUs
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Track live balances, thresholds, and register replenishment for {resolveText(activeStore.name)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search SKU, item..."
              className="px-3 py-1.5 pl-8 rounded-xl border border-border text-xs bg-muted/60 text-foreground focus:bg-card focus:outline-none focus:ring-1 focus:ring-ring w-48 sm:w-60"
            />
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-2" />
          </div>

          <button
            type="button"
            onClick={fetchInventory}
            className="p-2 rounded-xl border border-border text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title="Refresh Inventory"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Load failure is surfaced, never silent */}
      {loadFailed && (
        <div className="flex items-center justify-between gap-3 p-3 rounded-2xl border border-destructive/40 bg-destructive/10 text-destructive text-xs font-semibold">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {t('inventory.loadFailed', 'Inventory could not be loaded.')}
          </span>
          <button
            type="button"
            onClick={() => void fetchInventory()}
            className="px-3 py-1.5 rounded-xl bg-destructive text-destructive-foreground font-bold hover:opacity-90 transition-opacity shrink-0"
          >
            {t('action.retry', 'Retry')}
          </button>
        </div>
      )}

      {/* Inventory Table */}
      {isLoading ? (
        <LoadingSkeleton count={3} />
      ) : filteredInventory.length === 0 ? (
        <EmptyState
          title="No Inventory Records"
          description="No stock records found matching search query."
          icon={<Boxes className="w-6 h-6 text-muted-foreground/30" />}
        />
      ) : (
        <div className="bg-card text-card-foreground rounded-2xl border border-border shadow-xs overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-muted/60 border-b border-border text-muted-foreground font-bold uppercase text-[10px] tracking-wider">
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Item Name</th>
                <th className="py-3 px-4">Station</th>
                <th className="py-3 px-4">Current Stock</th>
                <th className="py-3 px-4">Threshold</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Last Updated</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredInventory.map((item) => {
                const name = resolveText(item.productName);

                return (
                  <tr key={item.sku} className="hover:bg-muted/40 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-foreground">{item.sku}</td>
                    <td className="py-3 px-4 font-bold text-foreground">{name}</td>
                    <td className="py-3 px-4 font-semibold text-muted-foreground">{item.station}</td>
                    <td className="py-3 px-4 font-bold text-sm text-foreground">
                      {item.availableStock} <span className="text-xs font-normal text-muted-foreground">{item.unitOfMeasure}</span>
                    </td>
                    <td className="py-3 px-4 text-muted-foreground">{item.minThreshold} {item.unitOfMeasure}</td>
                    <td className="py-3 px-4">
                      {item.isLowStock ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-destructive/15 text-destructive font-bold text-[11px]">
                          <AlertTriangle className="w-3 h-3" />
                          Low Stock
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-[11px]">
                          <CheckCircle2 className="w-3 h-3" />
                          Optimal
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-muted-foreground">{formatDateTime(item.lastUpdated)}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenAdjust(item, 'STOCK_IN')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 font-bold text-xs flex items-center gap-1"
                          title="Receive Stock"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Stock In</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenAdjust(item, 'DAMAGE')}
                          className="px-2.5 py-1 rounded-lg bg-muted text-muted-foreground hover:text-foreground font-bold text-xs flex items-center gap-1"
                          title="Write-off / Adjust"
                        >
                          <Minus className="w-3 h-3" />
                          <span>Adjust</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {adjustItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs">
          <div className="w-full max-w-md bg-card text-card-foreground rounded-3xl p-6 shadow-2xl border border-border space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h3 className="font-bold text-base text-foreground">
                  {movementType === 'STOCK_IN' ? 'Receive Stock In' : 'Adjust / Damage Write-off'}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {adjustItem.sku} • {resolveText(adjustItem.productName)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustItem(null)}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-foreground block mb-1">
                  Quantity ({adjustItem.unitOfMeasure})
                </label>
                <input
                  type="number"
                  min="1"
                  value={quantityDelta}
                  onChange={(e) => setQuantityDelta(parseInt(e.target.value) || 1)}
                  className="w-full px-3.5 py-2 rounded-xl border border-border font-bold text-sm bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>

              <div>
                <label className="font-bold text-foreground block mb-1">Reason / Reference</label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Supplier PO #4092 or Broken mug"
                  className="w-full px-3.5 py-2 rounded-xl border border-border bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-border flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustItem(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSubmitAdjustment}
                className="px-5 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs shadow-xs disabled:opacity-50"
              >
                {isSubmitting ? 'Recording...' : 'Confirm Transaction'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
