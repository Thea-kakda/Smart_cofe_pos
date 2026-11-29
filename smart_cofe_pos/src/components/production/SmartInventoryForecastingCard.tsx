import React, { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  LineChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  Sparkles,
  TrendingDown,
  TrendingUp,
  ShieldCheck,
  Zap,
  AlertTriangle,
  Clock,
  Layers,
  ArrowRight,
  Info,
  Calendar,
  CheckCircle2,
  DollarSign,
  Package,
  RotateCcw,
} from 'lucide-react';
import { useLocale } from '../../lib/i18n/locale-provider';
import { InventoryBalance } from '../../types/inventory';
import { DailySalesTrend } from '../../types/metrics';

export type ReplenishmentStrategy = 'aggressive' | 'conservative';
export type ForecastViewMode = 'depletion' | 'consumption' | 'normalized';

interface SmartInventoryForecastingCardProps {
  inventoryList?: InventoryBalance[];
  dailySalesTrends?: DailySalesTrend[];
  onOpenPurchaseOrder?: (strategy: ReplenishmentStrategy, recommendedItems: any[]) => void;
  onNavigateToFullPredictions?: () => void;
}

interface ForecastIngredientConfig {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  currentStock: number;
  minThreshold: number;
  costPerUnit: number;
  baseDailyBurnRate: number; // e.g. kg/day
  perishable: boolean;
  shelfLifeDays: number;
  leadTimeDays: number;
  color: string;
}

export const SmartInventoryForecastingCard: React.FC<SmartInventoryForecastingCardProps> = ({
  inventoryList = [],
  dailySalesTrends = [],
  onOpenPurchaseOrder,
  onNavigateToFullPredictions,
}) => {
  const { formatCurrency, resolveText } = useLocale();

  // Strategy state: Aggressive (Lean/JIT) vs Conservative (Safety Heavy)
  const [strategy, setStrategy] = useState<ReplenishmentStrategy>('aggressive');
  const [forecastHorizonDays, setForecastHorizonDays] = useState<7 | 14>(7);
  const [selectedIngredientId, setSelectedIngredientId] = useState<string>('inv-milk-dairy');
  const [viewMode, setViewMode] = useState<ForecastViewMode>('depletion');
  const [simulateReplenishmentArrival, setSimulateReplenishmentArrival] = useState<boolean>(true);

  // Default ingredient profiles with consumption weights
  const ingredients: ForecastIngredientConfig[] = useMemo(() => {
    // If inventoryList is populated, merge with realistic daily consumption rates
    const fallbackList: ForecastIngredientConfig[] = [
      {
        id: 'inv-milk-dairy',
        sku: 'ING-MILK-01',
        name: 'Whole Fresh Dairy Milk',
        category: 'Dairy',
        unit: 'L',
        currentStock: 4.0,
        minThreshold: 10.0,
        costPerUnit: 2.2,
        baseDailyBurnRate: 6.8,
        perishable: true,
        shelfLifeDays: 7,
        leadTimeDays: 1,
        color: '#f59e0b', // amber
      },
      {
        id: 'inv-beans-arabica',
        sku: 'ING-BEANS-01',
        name: 'Arabica Espresso Beans',
        category: 'Coffee Beans',
        unit: 'kg',
        currentStock: 18.5,
        minThreshold: 8.0,
        costPerUnit: 14.0,
        baseDailyBurnRate: 2.4,
        perishable: false,
        shelfLifeDays: 90,
        leadTimeDays: 3,
        color: '#8b5cf6', // purple
      },
      {
        id: 'inv-milk-oat',
        sku: 'ING-MILK-OAT',
        name: 'Barista Oat Milk',
        category: 'Dairy Alternative',
        unit: 'L',
        currentStock: 14.0,
        minThreshold: 5.0,
        costPerUnit: 3.5,
        baseDailyBurnRate: 2.8,
        perishable: true,
        shelfLifeDays: 14,
        leadTimeDays: 2,
        color: '#10b981', // emerald
      },
      {
        id: 'inv-croissant-dough',
        sku: 'ING-CROIS-01',
        name: 'Croissant Frozen Dough',
        category: 'Bakery Raw',
        unit: 'pcs',
        currentStock: 35.0,
        minThreshold: 15.0,
        costPerUnit: 1.1,
        baseDailyBurnRate: 18.0,
        perishable: true,
        shelfLifeDays: 21,
        leadTimeDays: 2,
        color: '#ec4899', // pink
      },
      {
        id: 'inv-cups-12oz',
        sku: 'PKG-CUP-12',
        name: 'Eco Cups 12oz',
        category: 'Packaging',
        unit: 'sleeve',
        currentStock: 22.0,
        minThreshold: 8.0,
        costPerUnit: 4.5,
        baseDailyBurnRate: 1.6,
        perishable: false,
        shelfLifeDays: 365,
        leadTimeDays: 4,
        color: '#06b6d4', // cyan
      },
    ];

    if (!inventoryList || inventoryList.length === 0) {
      return fallbackList;
    }

    // Merge actual inventory balances
    return fallbackList.map((fb) => {
      const live = inventoryList.find((i) => i.sku === fb.sku || i.id === fb.id);
      if (live) {
        return {
          ...fb,
          name: resolveText(live.name),
          currentStock: live.availableStock ?? live.currentStock,
          minThreshold: live.minThreshold,
          costPerUnit: live.costPerUnit || fb.costPerUnit,
        };
      }
      return fb;
    });
  }, [inventoryList, resolveText]);

  // Current active ingredient
  const currentIngredient = useMemo(() => {
    return ingredients.find((i) => i.id === selectedIngredientId) || ingredients[0];
  }, [ingredients, selectedIngredientId]);

  // Strategy parameters
  const strategyParams = useMemo(() => {
    if (strategy === 'aggressive') {
      return {
        key: 'aggressive' as const,
        label: 'Aggressive (Lean / JIT)',
        tagline: 'Minimizes holding capital & expiration risks with frequent, calibrated orders',
        safetyBufferMultiplier: 1.1, // 10% safety cushion
        reorderLeadTimeMultiplier: 1.05,
        reorderOrderBatchDays: 3.5, // order enough for 3.5 days
        stockoutRiskProbabilityPct: 4.2,
        color: '#f97316', // orange
        badgeBg: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
      };
    }
    return {
      key: 'conservative' as const,
      label: 'Conservative (High Reliability)',
      tagline: 'Prioritizes 100% operational availability with large safety buffers and bulk replenishment',
      safetyBufferMultiplier: 1.45, // 45% safety cushion
      reorderLeadTimeMultiplier: 1.35,
      reorderOrderBatchDays: 7.0, // order enough for full week
      stockoutRiskProbabilityPct: 0.2,
      color: '#3b82f6', // blue
      badgeBg: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
    };
  }, [strategy]);

  // Generate Daily Forecast Timeline Data
  const forecastChartData = useMemo(() => {
    const points: any[] = [];
    const today = new Date();

    // Day-of-week demand velocity modifiers (Mon -> Sun)
    const dayMultipliers = [1.25, 0.85, 0.9, 0.95, 1.1, 1.35, 1.4]; // 0=Sun, 1=Mon, ..., 6=Sat

    // Running inventory trackers
    let runningStockSingle = currentIngredient.currentStock;
    let runningStockReplenished = currentIngredient.currentStock;
    let pendingDeliveryDay: number | null = null;
    let pendingDeliveryAmount = 0;

    // Strategy Reorder Point for single ingredient
    const stratROP = parseFloat(
      (
        currentIngredient.baseDailyBurnRate *
          currentIngredient.leadTimeDays *
          strategyParams.safetyBufferMultiplier +
        (strategy === 'conservative' ? currentIngredient.minThreshold * 0.35 : 0)
      ).toFixed(1)
    );

    // Initial Day 0 (Today)
    points.push({
      dayIndex: 0,
      dateLabel: 'Today',
      dayOfWeek: today.toLocaleDateString(undefined, { weekday: 'short' }),
      isPeakDay: today.getDay() === 0 || today.getDay() === 6,
      dailyBurn: 0,
      stockUnreplenished: parseFloat(runningStockSingle.toFixed(1)),
      stockReplenished: parseFloat(runningStockReplenished.toFixed(1)),
      minThreshold: currentIngredient.minThreshold,
      strategyReorderPoint: stratROP,
      reorderEvent: null,
      deliveryEvent: null,
    });

    for (let day = 1; day <= forecastHorizonDays; day++) {
      const date = new Date(today);
      date.setDate(today.getDate() + day);
      const dayOfWeekNum = date.getDay();
      const dayOfWeekName = date.toLocaleDateString(undefined, { weekday: 'short' });
      const isWeekendPeak = dayOfWeekNum === 0 || dayOfWeekNum === 6;

      // Calculate daily burn for this day factoring day-of-week multiplier
      const dayFactor = dayMultipliers[dayOfWeekNum];
      const dailyBurnSingle = parseFloat((currentIngredient.baseDailyBurnRate * dayFactor).toFixed(2));

      // Check if pending delivery arrives today
      let deliveryReceived = 0;
      if (pendingDeliveryDay === day) {
        deliveryReceived = pendingDeliveryAmount;
        pendingDeliveryDay = null;
        pendingDeliveryAmount = 0;
      }

      // Update unreplenished running stock
      runningStockSingle = Math.max(0, runningStockSingle - dailyBurnSingle);

      // Update replenished running stock
      runningStockReplenished = Math.max(0, runningStockReplenished - dailyBurnSingle + deliveryReceived);

      // If stock drops below strategy ROP and no pending order, trigger simulated reorder
      let reorderTriggeredThisDay = false;
      if (
        simulateReplenishmentArrival &&
        runningStockReplenished <= stratROP &&
        pendingDeliveryDay === null
      ) {
        reorderTriggeredThisDay = true;
        pendingDeliveryDay = day + currentIngredient.leadTimeDays;
        pendingDeliveryAmount = parseFloat(
          (currentIngredient.baseDailyBurnRate * strategyParams.reorderOrderBatchDays).toFixed(1)
        );
      }

      const point: any = {
        dayIndex: day,
        dateLabel: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        dayOfWeek: dayOfWeekName,
        isPeakDay: isWeekendPeak,
        dailyBurn: dailyBurnSingle,
        stockUnreplenished: parseFloat(runningStockSingle.toFixed(1)),
        stockReplenished: parseFloat(runningStockReplenished.toFixed(1)),
        minThreshold: currentIngredient.minThreshold,
        strategyReorderPoint: stratROP,
        reorderEvent: reorderTriggeredThisDay ? `PO Triggered (Lead: ${currentIngredient.leadTimeDays}d)` : null,
        deliveryEvent: deliveryReceived > 0 ? `+${deliveryReceived} ${currentIngredient.unit} Delivered` : null,
      };

      // Also compute multi-ingredient normalized values (0-100% of initial capacity)
      ingredients.forEach((ing) => {
        const ingBurn = ing.baseDailyBurnRate * dayFactor;
        const normRemaining = Math.max(
          0,
          Math.min(100, Math.round(((ing.currentStock - ingBurn * day) / (ing.currentStock || 1)) * 100))
        );
        point[`norm_${ing.sku}`] = normRemaining;
      });

      points.push(point);
    }

    return points;
  }, [
    currentIngredient,
    forecastHorizonDays,
    strategy,
    strategyParams,
    simulateReplenishmentArrival,
    ingredients,
  ]);

  // Strategy Key Statistics for active ingredient
  const stats = useMemo(() => {
    const baseBurn = currentIngredient.baseDailyBurnRate;
    const leadTime = currentIngredient.leadTimeDays;
    const rop = parseFloat((baseBurn * leadTime * strategyParams.safetyBufferMultiplier).toFixed(1));
    const suggestedBatch = parseFloat((baseBurn * strategyParams.reorderOrderBatchDays).toFixed(1));
    const estimatedCost = parseFloat((suggestedBatch * currentIngredient.costPerUnit).toFixed(2));
    const daysUntilStockout =
      baseBurn > 0 ? parseFloat((currentIngredient.currentStock / baseBurn).toFixed(1)) : 99;

    const daysUntilRop =
      baseBurn > 0
        ? parseFloat((Math.max(0, currentIngredient.currentStock - rop) / baseBurn).toFixed(1))
        : 0;

    return {
      rop,
      suggestedBatch,
      estimatedCost,
      daysUntilStockout,
      daysUntilRop,
      safetyStockUnits: parseFloat((baseBurn * (strategyParams.safetyBufferMultiplier - 1) * leadTime).toFixed(1)),
    };
  }, [currentIngredient, strategyParams]);

  // Custom Chart Tooltip
  const renderCustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || !payload.length) return null;
    const data = payload[0].payload;

    return (
      <div className="p-3.5 bg-card/95 backdrop-blur-md text-card-foreground border border-border shadow-xl rounded-2xl text-xs space-y-2 min-w-56 animate-in fade-in duration-100">
        <div className="flex items-center justify-between border-b border-border/60 pb-1.5">
          <span className="font-bold text-foreground flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-primary" />
            <span>
              {data.dayOfWeek}, {data.dateLabel}
            </span>
          </span>
          {data.isPeakDay && (
            <span className="px-1.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
              Weekend Peak
            </span>
          )}
        </div>

        {viewMode === 'depletion' && (
          <div className="space-y-1.5 font-mono">
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground font-sans">
                {simulateReplenishmentArrival ? 'Simulated Stock:' : 'Projected Stock:'}
              </span>
              <strong className="text-foreground">
                {simulateReplenishmentArrival ? data.stockReplenished : data.stockUnreplenished}{' '}
                {currentIngredient.unit}
              </strong>
            </div>

            <div className="flex justify-between items-center text-[11px] text-muted-foreground">
              <span className="font-sans">Daily Consumption:</span>
              <span>
                -{data.dailyBurn} {currentIngredient.unit}
              </span>
            </div>

            <div className="flex justify-between items-center text-[11px]">
              <span className="text-muted-foreground font-sans">Strategy ROP:</span>
              <span className="text-amber-600 dark:text-amber-400">
                {data.strategyReorderPoint} {currentIngredient.unit}
              </span>
            </div>

            <div className="flex justify-between items-center text-[11px]">
              <span className="text-muted-foreground font-sans">Min Safe Threshold:</span>
              <span className="text-rose-600 dark:text-rose-400">
                {data.minThreshold} {currentIngredient.unit}
              </span>
            </div>

            {data.reorderEvent && (
              <div className="mt-1 pt-1 border-t border-amber-500/30 text-amber-600 dark:text-amber-400 text-[10px] font-sans font-bold flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>{data.reorderEvent}</span>
              </div>
            )}

            {data.deliveryEvent && (
              <div className="mt-1 pt-1 border-t border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-[10px] font-sans font-bold flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                <span>{data.deliveryEvent}</span>
              </div>
            )}
          </div>
        )}

        {viewMode === 'consumption' && (
          <div className="space-y-1 font-mono">
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground font-sans">Daily Demand:</span>
              <strong className="text-indigo-600 dark:text-indigo-400 font-bold">
                {data.dailyBurn} {currentIngredient.unit}
              </strong>
            </div>
            <div className="flex justify-between items-center text-[11px] text-muted-foreground">
              <span className="font-sans">Status:</span>
              <span className="font-sans">
                {data.isPeakDay ? 'High Volume Surge' : 'Standard Velocity'}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="p-5 bg-card text-card-foreground rounded-3xl border border-border shadow-xs space-y-5 animate-in fade-in duration-200">
      {/* Component Header & Replenishment Strategy Toggle */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-black text-lg text-foreground flex items-center gap-2">
                <span>Smart Inventory Forecasting</span>
                <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold uppercase tracking-wider">
                  Predictive Modeling
                </span>
              </h3>
              <p className="text-xs text-muted-foreground">
                Simulate ingredient depletion curves, reorder triggers, and buffer policies across weekend surge cycles.
              </p>
            </div>
          </div>
        </div>

        {/* Strategy Segmented Switcher */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="p-1 rounded-2xl bg-muted/60 border border-border flex items-center gap-1">
            <button
              type="button"
              id="strategy-aggressive-btn"
              onClick={() => setStrategy('aggressive')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                strategy === 'aggressive'
                  ? 'bg-orange-500 text-white shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              title="Aggressive (Lean/JIT): Low safety buffer (1.1x), lower holding capital, ideal for perishables."
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Aggressive (Lean / JIT)</span>
            </button>

            <button
              type="button"
              id="strategy-conservative-btn"
              onClick={() => setStrategy('conservative')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                strategy === 'conservative'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              title="Conservative (High Reliability): High safety buffer (1.45x), 99.8% availability, bulk replenishment."
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Conservative (Safe Buffer)</span>
            </button>
          </div>

          {onNavigateToFullPredictions && (
            <button
              type="button"
              onClick={onNavigateToFullPredictions}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-card hover:bg-muted text-foreground text-xs font-bold border border-border transition-colors cursor-pointer"
            >
              <span>Full Reorder Table →</span>
            </button>
          )}
        </div>
      </div>

      {/* Ingredient Selector Pills & Horizon Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 flex-wrap">
        {/* Ingredient Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {ingredients.map((ing) => {
            const isSelected = ing.id === selectedIngredientId;
            const isCritical = ing.currentStock <= ing.minThreshold;

            return (
              <button
                key={ing.id}
                type="button"
                onClick={() => setSelectedIngredientId(ing.id)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
                  isSelected
                    ? 'bg-card text-foreground border-primary shadow-xs ring-1 ring-primary'
                    : 'bg-muted/40 text-muted-foreground hover:text-foreground border-border'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: ing.color }}
                />
                <span>{ing.name}</span>
                {isCritical && (
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" />
                )}
                <span className="text-[10px] font-mono text-muted-foreground">
                  ({ing.currentStock} {ing.unit})
                </span>
              </button>
            );
          })}
        </div>

        {/* View mode & Horizon controls */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Mode toggle */}
          <div className="flex items-center p-0.5 rounded-xl bg-muted/60 border border-border text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setViewMode('depletion')}
              className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'depletion' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground'
              }`}
            >
              Stock Depletion
            </button>
            <button
              type="button"
              onClick={() => setViewMode('consumption')}
              className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'consumption' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground'
              }`}
            >
              Daily Burn
            </button>
          </div>

          {/* Horizon toggle */}
          <div className="flex items-center p-0.5 rounded-xl bg-muted/60 border border-border text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setForecastHorizonDays(7)}
              className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                forecastHorizonDays === 7 ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground'
              }`}
            >
              7 Days
            </button>
            <button
              type="button"
              onClick={() => setForecastHorizonDays(14)}
              className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                forecastHorizonDays === 14 ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground'
              }`}
            >
              14 Days
            </button>
          </div>
        </div>
      </div>

      {/* Strategy KPI Cards Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {/* 1. Strategy Reorder Point (ROP) */}
        <div className="p-3.5 bg-muted/30 rounded-2xl border border-border space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-[11px]">
            <span className="font-bold">Reorder Trigger (ROP)</span>
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
          </div>
          <div className="text-xl font-black font-mono text-foreground">
            {stats.rop} <span className="text-xs font-normal text-muted-foreground">{currentIngredient.unit}</span>
          </div>
          <p className="text-[10px] text-muted-foreground">
            Trigger PO when stock dips below this mark
          </p>
        </div>

        {/* 2. Suggested Reorder Batch */}
        <div className="p-3.5 bg-muted/30 rounded-2xl border border-border space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-[11px]">
            <span className="font-bold">Suggested Order Qty</span>
            <Package className="w-3.5 h-3.5 text-indigo-500" />
          </div>
          <div className="text-xl font-black font-mono text-indigo-600 dark:text-indigo-400">
            +{stats.suggestedBatch} <span className="text-xs font-normal text-muted-foreground">{currentIngredient.unit}</span>
          </div>
          <p className="text-[10px] text-muted-foreground">
            Est Cost: <strong className="text-foreground">{formatCurrency(stats.estimatedCost)}</strong>
          </p>
        </div>

        {/* 3. Safety Cushion Buffer */}
        <div className="p-3.5 bg-muted/30 rounded-2xl border border-border space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-[11px]">
            <span className="font-bold">Safety Stock Cushion</span>
            {strategy === 'aggressive' ? (
              <Zap className="w-3.5 h-3.5 text-orange-500" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 text-blue-500" />
            )}
          </div>
          <div className="text-xl font-black font-mono text-foreground">
            +{Math.round((strategyParams.safetyBufferMultiplier - 1) * 100)}%
            <span className="text-xs font-normal text-muted-foreground ml-1">
              ({stats.safetyStockUnits} {currentIngredient.unit})
            </span>
          </div>
          <p className="text-[10px] text-muted-foreground">
            {strategy === 'aggressive' ? 'Lean JIT risk tolerance' : 'Zero-stockout cushion'}
          </p>
        </div>

        {/* 4. Runout Countdown */}
        <div className="p-3.5 bg-muted/30 rounded-2xl border border-border space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-[11px]">
            <span className="font-bold">Depletion Runout</span>
            <Clock className="w-3.5 h-3.5 text-primary" />
          </div>
          <div
            className={`text-xl font-black font-mono ${
              stats.daysUntilStockout <= currentIngredient.leadTimeDays
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-foreground'
            }`}
          >
            {stats.daysUntilStockout} <span className="text-xs font-normal text-muted-foreground">days</span>
          </div>
          <p className="text-[10px] text-muted-foreground">
            Lead time: <strong className="text-foreground">{currentIngredient.leadTimeDays} days</strong>
          </p>
        </div>
      </div>

      {/* Line Chart Visualizer */}
      <div className="space-y-2">
        <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-3">
            <span className="font-bold text-foreground flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: currentIngredient.color }} />
              <span>{currentIngredient.name} Projected Trajectory</span>
            </span>
            <span className="text-[11px] text-muted-foreground hidden sm:inline">
              (Lead time: {currentIngredient.leadTimeDays}d • Unit: {currentIngredient.unit})
            </span>
          </div>

          {viewMode === 'depletion' && (
            <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                checked={simulateReplenishmentArrival}
                onChange={(e) => setSimulateReplenishmentArrival(e.target.checked)}
                className="rounded border-border text-primary focus:ring-primary h-3.5 w-3.5 cursor-pointer"
              />
              <span>Simulate Supplier Order Inflow</span>
            </label>
          )}
        </div>

        {/* The Recharts Container */}
        <div className="h-64 sm:h-72 w-full pt-2">
          <ResponsiveContainer width="100%" height="100%">
            {viewMode === 'consumption' ? (
              <ComposedChart data={forecastChartData} margin={{ top: 10, right: 15, left: -15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-border/50" />
                <XAxis
                  dataKey="dateLabel"
                  stroke="currentColor"
                  className="text-[11px] text-muted-foreground font-mono"
                  tickLine={false}
                  axisLine={{ stroke: 'currentColor', className: 'text-border' }}
                />
                <YAxis
                  stroke="currentColor"
                  className="text-[11px] text-muted-foreground font-mono"
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={renderCustomTooltip} />
                <Area
                  type="monotone"
                  dataKey="dailyBurn"
                  name="Daily Burn"
                  stroke="#6366f1"
                  fill="#6366f1"
                  fillOpacity={0.15}
                  strokeWidth={2.5}
                />
                <Line
                  type="monotone"
                  dataKey="dailyBurn"
                  stroke="#6366f1"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: '#6366f1' }}
                  activeDot={{ r: 5 }}
                />
              </ComposedChart>
            ) : (
              <LineChart data={forecastChartData} margin={{ top: 10, right: 15, left: -15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-border/50" />
                <XAxis
                  dataKey="dateLabel"
                  stroke="currentColor"
                  className="text-[11px] text-muted-foreground font-mono"
                  tickLine={false}
                  axisLine={{ stroke: 'currentColor', className: 'text-border' }}
                />
                <YAxis
                  stroke="currentColor"
                  className="text-[11px] text-muted-foreground font-mono"
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={renderCustomTooltip} />

                {/* Minimum Threshold Reference Line */}
                <ReferenceLine
                  y={currentIngredient.minThreshold}
                  stroke="#f43f5e"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  label={{
                    value: `Min Safe (${currentIngredient.minThreshold})`,
                    position: 'insideBottomRight',
                    fill: '#f43f5e',
                    fontSize: 10,
                    fontWeight: 700,
                  }}
                />

                {/* Strategy ROP Reference Line */}
                <ReferenceLine
                  y={stats.rop}
                  stroke={strategyParams.color}
                  strokeDasharray="3 3"
                  strokeWidth={1.5}
                  label={{
                    value: `${strategy === 'aggressive' ? 'Aggressive' : 'Conservative'} ROP (${stats.rop})`,
                    position: 'insideTopRight',
                    fill: strategyParams.color,
                    fontSize: 10,
                    fontWeight: 700,
                  }}
                />

                {/* Unreplenished Depletion Line (dashed grey) */}
                <Line
                  type="monotone"
                  dataKey="stockUnreplenished"
                  name="Unreplenished Runout"
                  stroke="#94a3b8"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                />

                {/* Active Stock Line (Replenished or Unreplenished) */}
                <Line
                  type="monotone"
                  dataKey={simulateReplenishmentArrival ? 'stockReplenished' : 'stockUnreplenished'}
                  name="Inventory Stock Level"
                  stroke={currentIngredient.color}
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: currentIngredient.color }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>

        {/* Chart Legend & Indicators */}
        <div className="flex items-center justify-between text-[11px] text-muted-foreground flex-wrap gap-2 pt-1 border-t border-border/40">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 rounded-full" style={{ backgroundColor: currentIngredient.color }} />
              <span>Projected Balance</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 border-b border-dashed border-rose-500" />
              <span className="text-rose-600 dark:text-rose-400">Min Safety Limit</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 border-b border-dashed" style={{ borderColor: strategyParams.color }} />
              <span style={{ color: strategyParams.color }}>Strategy Trigger (ROP)</span>
            </span>
          </div>

          <span className="font-mono text-[10px]">
            Model: Daily Burn × Surge Velocity + {Math.round((strategyParams.safetyBufferMultiplier - 1) * 100)}% Cushion
          </span>
        </div>
      </div>

      {/* Strategy Qualitative Guidance Box */}
      <div
        className={`p-4 rounded-2xl border transition-all ${
          strategy === 'aggressive'
            ? 'bg-orange-500/5 border-orange-500/20'
            : 'bg-blue-500/5 border-blue-500/20'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              {strategy === 'aggressive' ? (
                <Zap className="w-4 h-4 text-orange-600 dark:text-orange-400" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              )}
              <span className="text-xs font-black uppercase tracking-wider text-foreground">
                Policy Recommendation: {strategyParams.label}
              </span>
            </div>
            <p className="text-xs text-foreground/80 leading-relaxed">
              {strategy === 'aggressive'
                ? `Under Lean JIT replenishment, order ${stats.suggestedBatch} ${currentIngredient.unit} of ${currentIngredient.name} only once stock breaches ${stats.rop} ${currentIngredient.unit}. Ideal for short shelf-life fresh dairy, cutting tying up capital by ~$140/week.`
                : `Under High Reliability replenishment, order ${stats.suggestedBatch} ${currentIngredient.unit} in advance to insulate against sudden peak beverage spikes. Recommended for non-perishable coffee beans and cups to unlock supplier volume discounts.`}
            </p>
          </div>

          {onOpenPurchaseOrder && (
            <button
              type="button"
              onClick={() =>
                onOpenPurchaseOrder(strategy, [
                  {
                    sku: currentIngredient.sku,
                    name: currentIngredient.name,
                    orderQuantity: stats.suggestedBatch,
                    unit: currentIngredient.unit,
                    costPerUnit: currentIngredient.costPerUnit,
                    lineTotal: stats.estimatedCost,
                  },
                ])
              }
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-xs transition-colors cursor-pointer shrink-0 ${
                strategy === 'aggressive'
                  ? 'bg-orange-600 hover:bg-orange-700'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              <span>Draft PO ({formatCurrency(stats.estimatedCost)})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
