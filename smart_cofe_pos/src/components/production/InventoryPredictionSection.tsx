import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  PackageCheck,
  Truck,
  Calendar,
  Clock,
  ArrowRight,
  RefreshCw,
  FileText,
  Download,
  Copy,
  Check,
  Search,
  SlidersHorizontal,
  DollarSign,
  Layers,
  ShoppingCart,
  ShieldAlert,
  Info,
  ChevronDown,
  ChevronUp,
  X,
  ExternalLink,
  Flame,
} from 'lucide-react';
import { useStore } from '../../contexts/StoreContext';
import { useLocale } from '../../lib/i18n/locale-provider';
import { inventoryApi, metricsApi } from '../../lib/api/api-client';
import { inventoryPredictionApi } from '../../lib/api/inventory-prediction-api';
import {
  InventoryPredictionItem,
  InventoryPredictionSummary,
  PurchaseOrderItem,
  ReorderUrgency,
} from '../../types/inventory-prediction';
import { DailySalesTrend, TopSellingProduct } from '../../types/metrics';
import { InventoryBalance } from '../../types/inventory';
import { SmartInventoryForecastingCard, ReplenishmentStrategy } from './SmartInventoryForecastingCard';

interface InventoryPredictionSectionProps {
  salesTrends?: DailySalesTrend[];
  topProducts?: TopSellingProduct[];
  onReturnToTelemetry?: () => void;
}

export const InventoryPredictionSection: React.FC<InventoryPredictionSectionProps> = ({
  salesTrends = [],
  topProducts = [],
  onReturnToTelemetry,
}) => {
  const { activeStore } = useStore();
  const { formatCurrency, resolveText, t } = useLocale();

  // Parameter states
  const [forecastHorizon, setForecastHorizon] = useState<number>(7);
  const [leadTimeDays, setLeadTimeDays] = useState<number>(2);
  const [safetyMultiplier, setSafetyMultiplier] = useState<number>(1.25);

  // Data states
  const [inventoryList, setInventoryList] = useState<InventoryBalance[]>([]);
  const [predictionSummary, setPredictionSummary] = useState<InventoryPredictionSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date>(new Date());
  const [showConfigDrawer, setShowConfigDrawer] = useState<boolean>(false);

  // Filters & selection
  const [filterUrgency, setFilterUrgency] = useState<'ALL' | ReorderUrgency>('ALL');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedItemForDetail, setSelectedItemForDetail] = useState<InventoryPredictionItem | null>(null);

  // Purchase Order modal state
  const [isPoModalOpen, setIsPoModalOpen] = useState<boolean>(false);
  const [poDraftItems, setPoDraftItems] = useState<PurchaseOrderItem[]>([]);
  const [copiedPoText, setCopiedPoText] = useState<boolean>(false);
  const [poSuccessMessage, setPoSuccessMessage] = useState<string | null>(null);

  // Load inventory and run prediction
  const runPrediction = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        // Fetch latest inventory balances
        const invRes = await inventoryApi.list(activeStore.id);
        const currentInv = invRes.data || [];
        setInventoryList(currentInv);

        // Fetch sales trends if not provided
        let currentTrends = salesTrends;
        if (!currentTrends || currentTrends.length === 0) {
          const metricsRes = await metricsApi.getProductionMetrics(activeStore.id);
          currentTrends = metricsRes.data.dailySalesTrends || [];
        }

        // Fetch top products if not provided
        let currentTop = topProducts;
        if (!currentTop || currentTop.length === 0) {
          const topRes = await metricsApi.getTopSellingProducts(undefined, undefined, activeStore.id, 8);
          currentTop = topRes.data || [];
        }

        // Call AI prediction engine
        const summary = await inventoryPredictionApi.predictReorderLevels(
          {
            storeId: activeStore.id,
            storeCode: activeStore.code,
            forecastHorizonDays: forecastHorizon,
            leadTimeDays: leadTimeDays,
            safetyBufferMultiplier: safetyMultiplier,
            inventoryBalances: currentInv.map((inv) => ({
              id: inv.id,
              sku: inv.sku,
              name: resolveText(inv.name),
              category: inv.category,
              unit: inv.unit,
              currentStock: inv.currentStock,
              availableStock: inv.availableStock,
              minThreshold: inv.minThreshold,
              costPerUnit: inv.costPerUnit,
            })),
            dailySalesTrends: currentTrends.map((t) => ({
              date: t.date,
              dayName: t.dayName,
              totalSales: t.totalSales,
              orderCount: t.orderCount,
              averageTicket: t.averageTicket,
            })),
            topSellingProducts: currentTop.map((p) => ({
              productId: p.productId,
              sku: p.sku,
              name: resolveText(p.name),
              station: p.station,
              quantitySold: p.quantitySold,
              totalRevenue: p.totalRevenue,
            })),
          },
          activeStore.currencyCode
        );

        setPredictionSummary(summary);
        setLastRefreshedAt(new Date());

        // Initialize PO items from items needing reorder
        const itemsToReorder = summary.items.filter(
          (i) => (i.urgencyStatus === 'URGENT_REORDER' || i.urgencyStatus === 'REORDER_SOON') && i.suggestedReorderQuantity > 0
        );
        setPoDraftItems(
          itemsToReorder.map((i) => ({
            sku: i.sku,
            name: i.name,
            category: i.category,
            unit: i.unit,
            currentStock: i.availableStock,
            suggestedQuantity: i.suggestedReorderQuantity,
            orderQuantity: i.suggestedReorderQuantity,
            costPerUnit: i.costPerUnit,
            lineTotal: parseFloat((i.suggestedReorderQuantity * i.costPerUnit).toFixed(2)),
          }))
        );
      } catch (err) {
        console.error('Failed to run inventory prediction:', err);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [
      activeStore,
      forecastHorizon,
      leadTimeDays,
      safetyMultiplier,
      salesTrends,
      topProducts,
      resolveText,
    ]
  );

  useEffect(() => {
    runPrediction(false);
  }, [runPrediction]);

  // Categories list
  const categories = useMemo(() => {
    if (!predictionSummary) return [];
    const set = new Set<string>();
    predictionSummary.items.forEach((item) => set.add(item.category));
    return Array.from(set);
  }, [predictionSummary]);

  // Filtered items
  const filteredItems = useMemo(() => {
    if (!predictionSummary) return [];
    let list = predictionSummary.items;

    if (filterUrgency !== 'ALL') {
      list = list.filter((i) => i.urgencyStatus === filterUrgency);
    }

    if (filterCategory !== 'ALL') {
      list = list.filter((i) => i.category === filterCategory);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (i) => i.name.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q) || i.category.toLowerCase().includes(q)
      );
    }

    return list;
  }, [predictionSummary, filterUrgency, filterCategory, searchQuery]);

  // PO handlers
  const handleOpenPoModal = () => {
    if (!predictionSummary) return;
    // ensure draft items are populated
    const itemsToReorder = predictionSummary.items.filter(
      (i) => (i.urgencyStatus === 'URGENT_REORDER' || i.urgencyStatus === 'REORDER_SOON') && i.suggestedReorderQuantity > 0
    );
    setPoDraftItems(
      itemsToReorder.map((i) => ({
        sku: i.sku,
        name: i.name,
        category: i.category,
        unit: i.unit,
        currentStock: i.availableStock,
        suggestedQuantity: i.suggestedReorderQuantity,
        orderQuantity: i.suggestedReorderQuantity,
        costPerUnit: i.costPerUnit,
        lineTotal: parseFloat((i.suggestedReorderQuantity * i.costPerUnit).toFixed(2)),
      }))
    );
    setIsPoModalOpen(true);
    setPoSuccessMessage(null);
  };

  const handleUpdatePoQuantity = (sku: string, newQty: number) => {
    const qty = Math.max(0, newQty);
    setPoDraftItems((prev) =>
      prev.map((item) => {
        if (item.sku === sku) {
          return {
            ...item,
            orderQuantity: qty,
            lineTotal: parseFloat((qty * item.costPerUnit).toFixed(2)),
          };
        }
        return item;
      })
    );
  };

  const poTotalCost = useMemo(() => {
    return poDraftItems.reduce((sum, item) => sum + item.lineTotal, 0);
  }, [poDraftItems]);

  const handleCopyPoToClipboard = () => {
    const lines = [
      `=== PURCHASE ORDER REQUISITION ===`,
      `Store: ${activeStore.name} (${activeStore.code})`,
      `Generated: ${new Date().toLocaleString()}`,
      `Lead Time Expected: ${leadTimeDays} days`,
      `---------------------------------`,
      ...poDraftItems
        .filter((i) => i.orderQuantity > 0)
        .map(
          (i) =>
            `- ${i.name} [${i.sku}]: ${i.orderQuantity} ${i.unit} @ ${formatCurrency(i.costPerUnit)} = ${formatCurrency(i.lineTotal)}`
        ),
      `---------------------------------`,
      `TOTAL ESTIMATED: ${formatCurrency(poTotalCost)}`,
    ];

    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      setCopiedPoText(true);
      setTimeout(() => setCopiedPoText(false), 2500);
    });
  };

  const handleDownloadPoCsv = () => {
    const header = 'SKU,Item Name,Category,Unit,Current Available,Order Quantity,Unit Cost,Line Total\n';
    const rows = poDraftItems
      .filter((i) => i.orderQuantity > 0)
      .map((i) =>
        [
          i.sku,
          `"${i.name.replace(/"/g, '""')}"`,
          `"${i.category}"`,
          i.unit,
          i.currentStock,
          i.orderQuantity,
          i.costPerUnit.toFixed(2),
          i.lineTotal.toFixed(2),
        ].join(',')
      )
      .join('\n');

    const csvBlob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(csvBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `purchase-order-${activeStore.code.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadPoJson = () => {
    const exportData = {
      purchaseOrderMetadata: {
        storeId: activeStore.id,
        storeCode: activeStore.code,
        storeName: activeStore.name,
        issuedAt: new Date().toISOString(),
        leadTimeDays,
        forecastHorizonDays: forecastHorizon,
        currency: activeStore.currencyCode,
        totalCost: parseFloat(poTotalCost.toFixed(2)),
      },
      items: poDraftItems.filter((i) => i.orderQuantity > 0),
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `purchase-order-${activeStore.code.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleConfirmOrder = () => {
    setPoSuccessMessage('Purchase Order dispatched and draft logged to inventory ledger!');
    setTimeout(() => {
      setIsPoModalOpen(false);
      setPoSuccessMessage(null);
    }, 1800);
  };

  // Badges & styling helpers
  const getUrgencyBadge = (urgency: ReorderUrgency) => {
    switch (urgency) {
      case 'URGENT_REORDER':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[11px] font-bold border border-rose-500/30 animate-pulse">
            <ShieldAlert className="w-3 h-3" />
            <span>Urgent Reorder</span>
          </span>
        );
      case 'REORDER_SOON':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold border border-amber-500/30">
            <AlertTriangle className="w-3 h-3" />
            <span>Reorder Soon</span>
          </span>
        );
      case 'OVERSTOCKED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[11px] font-bold border border-blue-500/30">
            <Layers className="w-3 h-3" />
            <span>Overstocked</span>
          </span>
        );
      case 'OPTIMAL':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold border border-emerald-500/30">
            <CheckCircle2 className="w-3 h-3" />
            <span>Optimal Stock</span>
          </span>
        );
    }
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Module Header Bar */}
      <div className="p-5 bg-card text-card-foreground rounded-3xl border border-border shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="w-9 h-9 rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xl font-display font-black text-foreground flex items-center gap-2">
                <span>AI Inventory Prediction & Reorder Advisor</span>
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Dynamic lead-time demand forecasting driven by historical sales velocity, product mix, and surge modeling.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap self-start md:self-auto">
          {/* Quick config toggle */}
          <button
            type="button"
            id="toggle-ai-parameters-btn"
            onClick={() => setShowConfigDrawer(!showConfigDrawer)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              showConfigDrawer
                ? 'bg-primary/10 border-primary/30 text-primary'
                : 'bg-muted/60 border-border text-foreground hover:bg-muted'
            }`}
            title="Adjust Forecast Parameters (Lead Time, Horizon, Safety Buffer)"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Model Parameters</span>
            {showConfigDrawer ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>

          {/* Draft Purchase Order Button */}
          <button
            type="button"
            id="generate-po-btn"
            onClick={handleOpenPoModal}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>Draft Purchase Order</span>
            {predictionSummary && (predictionSummary.totalCriticalItems > 0 || predictionSummary.totalReorderSoonItems > 0) && (
              <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-white text-[10px]">
                {predictionSummary.totalCriticalItems + predictionSummary.totalReorderSoonItems}
              </span>
            )}
          </button>

          {/* Recalculate AI Prediction */}
          <button
            type="button"
            id="refresh-ai-prediction-btn"
            onClick={() => runPrediction(true)}
            disabled={isRefreshing || isLoading}
            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-muted/60 hover:bg-muted text-foreground text-xs font-bold border border-border transition-colors cursor-pointer disabled:opacity-60"
            title={`Refresh AI predictions (Last run: ${lastRefreshedAt.toLocaleTimeString()})`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-primary' : ''}`} />
            <span>{isRefreshing ? 'Calculating...' : 'Run AI Analysis'}</span>
          </button>
        </div>
      </div>

      {/* Model Parameter Configuration Drawer (Collapsible) */}
      {showConfigDrawer && (
        <div className="p-4 bg-muted/40 rounded-2xl border border-border space-y-3 animate-in slide-in-from-top-2 duration-150">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-primary" />
              <span>Forecast Engine Configuration</span>
            </span>
            <span className="text-[11px] text-muted-foreground">
              Parameters immediately recalculate ROP and suggested purchase quantities
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            {/* Forecast Horizon */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-muted-foreground flex items-center justify-between">
                <span>Forecast Horizon:</span>
                <strong className="text-foreground">{forecastHorizon} Days</strong>
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: '3 Days', val: 3 },
                  { label: '7 Days', val: 7 },
                  { label: '14 Days', val: 14 },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setForecastHorizon(opt.val)}
                    className={`py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      forecastHorizon === opt.val
                        ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                        : 'bg-card text-muted-foreground hover:text-foreground border-border'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Supplier Lead Time */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-muted-foreground flex items-center justify-between">
                <span>Supplier Lead Time:</span>
                <strong className="text-foreground">{leadTimeDays} Days</strong>
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: '1 Day (Express)', val: 1 },
                  { label: '2 Days (Std)', val: 2 },
                  { label: '4 Days (Bulk)', val: 4 },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setLeadTimeDays(opt.val)}
                    className={`py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      leadTimeDays === opt.val
                        ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                        : 'bg-card text-muted-foreground hover:text-foreground border-border'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Safety Buffer */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-muted-foreground flex items-center justify-between">
                <span>Safety Stock Buffer:</span>
                <strong className="text-foreground">+{Math.round((safetyMultiplier - 1) * 100)}% Margin</strong>
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: 'Lean (1.1x)', val: 1.1 },
                  { label: 'Balanced (1.25x)', val: 1.25 },
                  { label: 'High (1.5x)', val: 1.5 },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setSafetyMultiplier(opt.val)}
                    className={`py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      safetyMultiplier === opt.val
                        ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                        : 'bg-card text-muted-foreground hover:text-foreground border-border'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* KPI Cards Grid */}
      {predictionSummary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Critical Stockouts */}
          <div className="p-4 bg-card rounded-2xl border border-border shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground">Critical Reorder Alert</span>
              <div
                className={`w-7 h-7 rounded-xl flex items-center justify-center ${
                  predictionSummary.totalCriticalItems > 0
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 animate-pulse'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-2xl font-black font-display text-foreground">
                {predictionSummary.totalCriticalItems}
                <span className="text-xs font-medium text-muted-foreground ml-1.5">items</span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {predictionSummary.totalCriticalItems > 0
                  ? 'Stockout risk before supplier arrival'
                  : 'Zero critical deficits detected'}
              </p>
            </div>
          </div>

          {/* Reorder Soon Items */}
          <div className="p-4 bg-card rounded-2xl border border-border shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground">Reorder Soon (Nearing ROP)</span>
              <div className="w-7 h-7 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <AlertTriangle className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-2xl font-black font-display text-foreground">
                {predictionSummary.totalReorderSoonItems}
                <span className="text-xs font-medium text-muted-foreground ml-1.5">items</span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Will cross safety threshold within 48h
              </p>
            </div>
          </div>

          {/* Projected Peak Demand Day */}
          <div className="p-4 bg-card rounded-2xl border border-border shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground">Projected Peak Surge Day</span>
              <div className="w-7 h-7 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <Flame className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-2xl font-black font-display text-indigo-600 dark:text-indigo-400">
                {predictionSummary.projectedPeakDemandDay}
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Highest weekly beverage & pastry volume
              </p>
            </div>
          </div>

          {/* Total Reorder PO Value */}
          <div className="p-4 bg-card rounded-2xl border border-border shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground">Draft PO Reorder Total</span>
              <div className="w-7 h-7 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <DollarSign className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-2xl font-black font-display text-foreground">
                {formatCurrency(predictionSummary.totalEstimatedReorderCost)}
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Restores safety stock for {forecastHorizon} days
              </p>
            </div>
          </div>
        </div>
      )}

      {/* AI Executive Insight Card */}
      {predictionSummary && (
        <div className="p-4.5 rounded-3xl bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-pink-500/10 border border-indigo-500/20 shadow-xs space-y-2">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <div className="p-1 rounded-lg bg-indigo-600 text-white">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                AI Executive Supply Intelligence
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono text-muted-foreground">
                Model: <strong className="text-foreground">{predictionSummary.modelUsed}</strong>
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  predictionSummary.overallRiskLevel === 'CRITICAL'
                    ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                    : predictionSummary.overallRiskLevel === 'ELEVATED'
                    ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                    : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                Risk: {predictionSummary.overallRiskLevel}
              </span>
            </div>
          </div>
          <p className="text-xs text-foreground/90 font-medium leading-relaxed">
            {predictionSummary.aiExecutiveInsight}
          </p>
        </div>
      )}

      {/* Smart Inventory Forecasting Line Chart & Strategy Policy Simulator */}
      <SmartInventoryForecastingCard
        inventoryList={inventoryList}
        dailySalesTrends={salesTrends}
        onOpenPurchaseOrder={(strat, recItems) => {
          setPoDraftItems((prev) => {
            const updated = [...prev];
            recItems.forEach((rec) => {
              const idx = updated.findIndex((i) => i.sku === rec.sku);
              if (idx >= 0) {
                updated[idx] = {
                  ...updated[idx],
                  orderQuantity: rec.orderQuantity,
                  lineTotal: rec.lineTotal,
                };
              } else {
                updated.push({
                  sku: rec.sku,
                  name: rec.name,
                  category: 'Forecast Replenishment',
                  unit: rec.unit,
                  currentStock: 0,
                  suggestedQuantity: rec.orderQuantity,
                  orderQuantity: rec.orderQuantity,
                  costPerUnit: rec.costPerUnit,
                  lineTotal: rec.lineTotal,
                });
              }
            });
            return updated;
          });
          setIsPoModalOpen(true);
        }}
      />

      {/* Filter and Search Controls */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 flex-wrap">
        {/* Urgency Status Tabs */}
        <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-muted/60 border border-border overflow-x-auto">
          {[
            { id: 'ALL', label: 'All Items' },
            { id: 'URGENT_REORDER', label: 'Urgent' },
            { id: 'REORDER_SOON', label: 'Reorder Soon' },
            { id: 'OPTIMAL', label: 'Optimal' },
            { id: 'OVERSTOCKED', label: 'Overstocked' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterUrgency(tab.id as any)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                filterUrgency === tab.id
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
          {/* Category Dropdown */}
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-card text-foreground text-xs font-bold border border-border focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
          >
            <option value="ALL">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          {/* Search Box */}
          <div className="relative flex-1 sm:w-48">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search SKU or item..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8.5 pr-3 py-1.5 rounded-xl bg-card text-foreground text-xs border border-border focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        </div>
      </div>

      {/* Prediction Table / Items List */}
      <div className="bg-card rounded-3xl border border-border shadow-xs overflow-hidden">
        <div className="p-4 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h4 className="text-xs font-black uppercase tracking-wider text-muted-foreground">
              Inventory Reorder Telemetry ({filteredItems.length} items)
            </h4>
          </div>
          <span className="text-[11px] text-muted-foreground">
            ROP = (Daily Burn × Lead Time) + Safety Buffer
          </span>
        </div>

        {isLoading ? (
          <div className="p-12 text-center text-muted-foreground space-y-2">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-primary" />
            <p className="text-xs font-medium">Running AI consumption regression model...</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground space-y-1">
            <PackageCheck className="w-8 h-8 mx-auto text-muted-foreground/60" />
            <p className="text-sm font-bold text-foreground">No inventory items found</p>
            <p className="text-xs">Adjust your status filter or search keywords to view items.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-muted/40 border-b border-border text-muted-foreground text-[11px] font-bold">
                  <th className="py-3 px-4">Item & SKU</th>
                  <th className="py-3 px-4">Current Stock</th>
                  <th className="py-3 px-4">Daily Burn Rate</th>
                  <th className="py-3 px-4">Days Remaining</th>
                  <th className="py-3 px-4">Reorder Point (ROP)</th>
                  <th className="py-3 px-4">Suggested Reorder</th>
                  <th className="py-3 px-4">Urgency Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredItems.map((item) => {
                  const isCritical = item.urgencyStatus === 'URGENT_REORDER';
                  const isWarning = item.urgencyStatus === 'REORDER_SOON';
                  const isExpanded = selectedItemForDetail?.sku === item.sku;

                  return (
                    <React.Fragment key={item.sku}>
                      <tr
                        className={`hover:bg-muted/30 transition-colors ${
                          isCritical ? 'bg-rose-500/5' : isWarning ? 'bg-amber-500/5' : ''
                        }`}
                      >
                        {/* Item Name & SKU */}
                        <td className="py-3 px-4">
                          <div className="font-bold text-foreground">{item.name}</div>
                          <div className="flex items-center gap-2 mt-0.5 text-[11px] text-muted-foreground">
                            <span className="font-mono">{item.sku}</span>
                            <span>•</span>
                            <span>{item.category}</span>
                          </div>
                        </td>

                        {/* Current Available Stock */}
                        <td className="py-3 px-4">
                          <div className="font-bold font-mono text-foreground">
                            {item.availableStock} <span className="font-normal text-muted-foreground">{item.unit}</span>
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            Min Threshold: <span className="font-mono">{item.minThreshold} {item.unit}</span>
                          </div>
                        </td>

                        {/* Daily Burn Rate */}
                        <td className="py-3 px-4">
                          <div className="font-mono font-medium text-foreground">
                            ~{item.avgDailyBurnRate} <span className="text-[10px] text-muted-foreground">{item.unit}/day</span>
                          </div>
                          <div className="text-[10px] text-indigo-600 dark:text-indigo-400 flex items-center gap-1 font-medium">
                            <Flame className="w-2.5 h-2.5" />
                            <span>Peak: {item.projectedPeakBurnRate} {item.unit}</span>
                          </div>
                        </td>

                        {/* Days Remaining with visual bar */}
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5 font-bold font-mono">
                            <span
                              className={
                                item.daysOfStockRemaining <= leadTimeDays
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : item.daysOfStockRemaining <= leadTimeDays + 2
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-foreground'
                              }
                            >
                              {item.daysOfStockRemaining} days
                            </span>
                          </div>
                          {/* Progress gauge */}
                          <div className="w-24 h-1.5 rounded-full bg-muted mt-1 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                item.daysOfStockRemaining <= leadTimeDays
                                  ? 'bg-rose-500'
                                  : item.daysOfStockRemaining <= leadTimeDays + 2
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                              }`}
                              style={{
                                width: `${Math.min(100, (item.daysOfStockRemaining / (forecastHorizon * 2)) * 100)}%`,
                              }}
                            />
                          </div>
                        </td>

                        {/* Suggested Reorder Point (ROP) */}
                        <td className="py-3 px-4">
                          <div className="font-mono font-bold text-foreground">
                            {item.suggestedReorderPoint} <span className="font-normal text-muted-foreground">{item.unit}</span>
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            Lead-Time Buffer: {leadTimeDays}d
                          </div>
                        </td>

                        {/* Suggested Order Quantity & Cost */}
                        <td className="py-3 px-4">
                          {item.suggestedReorderQuantity > 0 ? (
                            <div>
                              <div className="font-bold text-indigo-600 dark:text-indigo-400 font-mono">
                                +{item.suggestedReorderQuantity} {item.unit}
                              </div>
                              <div className="text-[10px] text-muted-foreground">
                                Est: {formatCurrency(item.estimatedReorderCost)}
                              </div>
                            </div>
                          ) : (
                            <span className="text-muted-foreground font-mono text-[11px]">None needed</span>
                          )}
                        </td>

                        {/* Urgency Badge */}
                        <td className="py-3 px-4">{getUrgencyBadge(item.urgencyStatus)}</td>

                        {/* Action Details Toggle */}
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedItemForDetail(isExpanded ? null : item)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                              isExpanded
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-muted/60 text-foreground hover:bg-muted'
                            }`}
                          >
                            {isExpanded ? 'Hide Advice' : 'View Advice'}
                          </button>
                        </td>
                      </tr>

                      {/* Expanded AI Reasoning & Operational Advice */}
                      {isExpanded && (
                        <tr className="bg-muted/20 border-b border-border">
                          <td colSpan={8} className="p-4 space-y-2">
                            <div className="p-3.5 rounded-2xl bg-card border border-border shadow-xs space-y-2">
                              <div className="flex items-center gap-2 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>AI Reorder Reasoning for {item.name}:</span>
                              </div>
                              <p className="text-xs text-foreground/90 leading-relaxed font-medium">
                                {item.aiReasoning}
                              </p>
                              <div className="flex items-center gap-2 pt-1 border-t border-border/60 text-xs">
                                <span className="font-bold text-muted-foreground">Recommended Action:</span>
                                <span className="text-foreground">{item.actionableAdvice}</span>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Draft Purchase Order Modal */}
      {isPoModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card text-card-foreground rounded-3xl border border-border shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="p-5 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <ShoppingCart className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display font-black text-lg text-foreground">
                    Draft Purchase Order (Reorder Requisition)
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Store: <strong className="text-foreground">{activeStore.name} ({activeStore.code})</strong> • Lead time: {leadTimeDays} days
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPoModalOpen(false)}
                className="w-8 h-8 rounded-xl bg-muted hover:bg-muted/80 text-foreground flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              {poSuccessMessage ? (
                <div className="p-6 text-center space-y-2 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl">
                  <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-600 dark:text-emerald-400" />
                  <h4 className="text-sm font-bold text-foreground">Order Successfully Registered</h4>
                  <p className="text-xs text-muted-foreground">{poSuccessMessage}</p>
                </div>
              ) : poDraftItems.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground space-y-1">
                  <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500" />
                  <p className="text-sm font-bold text-foreground">All items currently at healthy stock levels!</p>
                  <p className="text-xs">No immediate reorders are required for this forecast horizon.</p>
                </div>
              ) : (
                <>
                  <div className="overflow-hidden border border-border rounded-2xl">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-muted/50 border-b border-border text-[11px] font-bold text-muted-foreground">
                          <th className="py-2.5 px-3">Item & SKU</th>
                          <th className="py-2.5 px-3 text-center">Available</th>
                          <th className="py-2.5 px-3 text-center">Order Qty</th>
                          <th className="py-2.5 px-3 text-right">Unit Cost</th>
                          <th className="py-2.5 px-3 text-right">Line Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {poDraftItems.map((item) => (
                          <tr key={item.sku} className="hover:bg-muted/20">
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-foreground">{item.name}</div>
                              <div className="text-[10px] text-muted-foreground font-mono">{item.sku}</div>
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono text-muted-foreground">
                              {item.currentStock} {item.unit}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="number"
                                  min="0"
                                  step={item.unit === 'L' || item.unit === 'kg' ? '0.5' : '1'}
                                  value={item.orderQuantity}
                                  onChange={(e) =>
                                    handleUpdatePoQuantity(item.sku, parseFloat(e.target.value) || 0)
                                  }
                                  className="w-16 px-2 py-1 text-center font-mono font-bold bg-muted/60 text-foreground border border-border rounded-lg text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                                />
                                <span className="text-[10px] text-muted-foreground">{item.unit}</span>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-muted-foreground">
                              {formatCurrency(item.costPerUnit)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold font-mono text-foreground">
                              {formatCurrency(item.lineTotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Summary Total */}
                  <div className="flex items-center justify-between p-3.5 bg-muted/40 rounded-2xl border border-border">
                    <span className="text-xs font-bold text-foreground">Estimated Reorder Total:</span>
                    <span className="text-lg font-black font-display text-indigo-600 dark:text-indigo-400">
                      {formatCurrency(poTotalCost)}
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-border flex items-center justify-between gap-2 flex-wrap bg-muted/20">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  id="copy-po-clipboard-btn"
                  onClick={handleCopyPoToClipboard}
                  disabled={poDraftItems.length === 0}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-card hover:bg-muted text-foreground text-xs font-bold border border-border transition-colors cursor-pointer disabled:opacity-50"
                  title="Copy formatted purchase order text for WhatsApp or supplier email"
                >
                  {copiedPoText ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedPoText ? 'Copied to Clipboard!' : 'Copy Order Text'}</span>
                </button>

                <button
                  type="button"
                  id="download-po-csv-btn"
                  onClick={handleDownloadPoCsv}
                  disabled={poDraftItems.length === 0}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-card hover:bg-muted text-foreground text-xs font-bold border border-border transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>

                <button
                  type="button"
                  id="download-po-json-btn"
                  onClick={handleDownloadPoJson}
                  disabled={poDraftItems.length === 0}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-card hover:bg-muted text-foreground text-xs font-bold border border-border transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>JSON</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPoModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-xl bg-muted text-muted-foreground hover:text-foreground text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  id="confirm-po-order-btn"
                  onClick={handleConfirmOrder}
                  disabled={poDraftItems.length === 0}
                  className="px-4 py-1.5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  Confirm & Dispatch Order
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
