import React, { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { DailySalesTrend } from '../../types/metrics';
import { useLocale } from '../../lib/i18n/locale-provider';
import {
  TrendingUp,
  DollarSign,
  ShoppingBag,
  BarChart3,
  Calendar,
  Sparkles,
  ArrowUpRight,
  ArrowDownRight,
  GitCompare,
} from 'lucide-react';

export interface ComparisonTrendPoint extends DailySalesTrend {
  prevDate?: string;
  prevLabel?: string;
  prevDayName?: string;
  prevTotalSales?: number;
  prevOrderCount?: number;
  prevAverageTicket?: number;
}

interface DailySalesTrendsCardProps {
  trends?: DailySalesTrend[];
  currencyCode?: string;
  rangeLabel?: string;
  isCompareEnabled?: boolean;
  onToggleCompare?: () => void;
  previousPeriodTrends?: DailySalesTrend[];
  previousPeriodLabel?: string;
}

type ViewMode = 'sales' | 'orders' | 'combined';

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    value: number;
    dataKey: string;
    payload: ComparisonTrendPoint;
  }>;
  currencyCode: string;
  formatCurrency: (amount: number, currency?: string) => string;
  isCompareEnabled?: boolean;
}

const CustomChartTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  currencyCode,
  formatCurrency,
  isCompareEnabled,
}) => {
  if (!active || !payload || !payload.length) return null;

  const data = payload[0]?.payload;
  if (!data) return null;

  const hasCompare = isCompareEnabled && data.prevTotalSales !== undefined;

  return (
    <div className="bg-popover text-popover-foreground border border-border rounded-xl p-3 shadow-lg text-xs space-y-2.5 min-w-[200px]">
      <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-1.5 font-bold">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-primary" />
          <span className="text-foreground">{data.label}</span>
        </div>
        <span className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-semibold text-muted-foreground uppercase">
          {data.dayName}
        </span>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="w-2 h-2 rounded-full bg-primary" />
            {hasCompare ? 'Current Sales:' : 'Total Sales:'}
          </span>
          <span className="font-bold text-foreground font-mono">
            {formatCurrency(data.totalSales, currencyCode)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="w-2 h-2 rounded-full bg-secondary" />
            {hasCompare ? 'Current Orders:' : 'Orders:'}
          </span>
          <span className="font-bold text-foreground font-mono">
            {data.orderCount} orders
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1 border-t border-border/40 text-[11px]">
          <span className="text-muted-foreground">Avg Ticket:</span>
          <span className="font-semibold text-primary font-mono">
            {formatCurrency(data.averageTicket, currencyCode)}
          </span>
        </div>
      </div>

      {/* Compare Previous Period Overlay in Tooltip */}
      {hasCompare && (
        <div className="pt-2 border-t border-dashed border-border/70 space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            <span className="flex items-center gap-1">
              <span className="w-2 h-0.5 bg-slate-400 inline-block" />
              Prior: {data.prevLabel} ({data.prevDayName})
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 text-[11px]">
            <span className="text-muted-foreground">Prior Sales:</span>
            <span className="font-mono font-semibold text-foreground">
              {formatCurrency(data.prevTotalSales || 0, currencyCode)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 text-[11px]">
            <span className="text-muted-foreground">Prior Orders:</span>
            <span className="font-mono font-semibold text-foreground">
              {data.prevOrderCount || 0} orders
            </span>
          </div>

          {data.prevTotalSales !== undefined && data.prevTotalSales > 0 && (
            <div className="flex items-center justify-between gap-3 pt-1 border-t border-border/40 text-[11px]">
              <span className="text-muted-foreground">Period Variance:</span>
              {(() => {
                const diff = data.totalSales - data.prevTotalSales;
                const pct = (diff / data.prevTotalSales) * 100;
                const isPos = diff >= 0;
                return (
                  <span
                    className={`font-mono font-bold flex items-center gap-0.5 ${
                      isPos ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {isPos ? '+' : ''}{formatCurrency(diff, currencyCode)} ({isPos ? '+' : ''}{pct.toFixed(1)}%)
                  </span>
                );
              })()}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const DailySalesTrendsCard: React.FC<DailySalesTrendsCardProps> = ({
  trends = [],
  currencyCode = 'USD',
  rangeLabel = 'Last 7 Days',
  isCompareEnabled = false,
  onToggleCompare,
  previousPeriodTrends = [],
  previousPeriodLabel = 'Previous Period',
}) => {
  const { formatCurrency } = useLocale();
  const [viewMode, setViewMode] = useState<ViewMode>('sales');

  const chartData = useMemo<ComparisonTrendPoint[]>(() => {
    if (!trends || trends.length === 0) return [];
    if (!isCompareEnabled || !previousPeriodTrends || previousPeriodTrends.length === 0) {
      return trends;
    }

    return trends.map((curr, idx) => {
      const prev = previousPeriodTrends[idx];
      return {
        ...curr,
        prevDate: prev?.date,
        prevLabel: prev?.label,
        prevDayName: prev?.dayName,
        prevTotalSales: prev ? prev.totalSales : undefined,
        prevOrderCount: prev ? prev.orderCount : undefined,
        prevAverageTicket: prev ? prev.averageTicket : undefined,
      };
    });
  }, [trends, isCompareEnabled, previousPeriodTrends]);

  const stats = useMemo(() => {
    if (!trends || trends.length === 0) {
      return {
        totalSales7d: 0,
        totalOrders7d: 0,
        avgDailySales: 0,
        peakDay: null as DailySalesTrend | null,
        growthVsAvg: 0,
        prevTotalSales: 0,
        prevTotalOrders: 0,
        prevAvgDailySales: 0,
        salesChangePct: 0,
        ordersChangePct: 0,
      };
    }

    const totalSales7d = trends.reduce((acc, curr) => acc + (curr.totalSales || 0), 0);
    const totalOrders7d = trends.reduce((acc, curr) => acc + (curr.orderCount || 0), 0);
    const avgDailySales = totalSales7d / trends.length;

    let peakDay = trends[0];
    for (const item of trends) {
      if (item.totalSales > peakDay.totalSales) {
        peakDay = item;
      }
    }

    const latestDay = trends[trends.length - 1];
    const growthVsAvg =
      avgDailySales > 0 ? ((latestDay.totalSales - avgDailySales) / avgDailySales) * 100 : 0;

    let prevTotalSales = 0;
    let prevTotalOrders = 0;
    let prevAvgDailySales = 0;
    let salesChangePct = 0;
    let ordersChangePct = 0;

    if (previousPeriodTrends && previousPeriodTrends.length > 0) {
      prevTotalSales = previousPeriodTrends.reduce((acc, curr) => acc + (curr.totalSales || 0), 0);
      prevTotalOrders = previousPeriodTrends.reduce((acc, curr) => acc + (curr.orderCount || 0), 0);
      prevAvgDailySales = prevTotalSales / previousPeriodTrends.length;

      salesChangePct =
        prevTotalSales > 0 ? ((totalSales7d - prevTotalSales) / prevTotalSales) * 100 : 0;
      ordersChangePct =
        prevTotalOrders > 0 ? ((totalOrders7d - prevTotalOrders) / prevTotalOrders) * 100 : 0;
    }

    return {
      totalSales7d,
      totalOrders7d,
      avgDailySales,
      peakDay,
      growthVsAvg,
      prevTotalSales,
      prevTotalOrders,
      prevAvgDailySales,
      salesChangePct,
      ordersChangePct,
    };
  }, [trends, previousPeriodTrends]);

  if (!trends || trends.length === 0) {
    return (
      <div
        id="daily-sales-trend-card-empty"
        className="p-6 bg-card text-card-foreground rounded-3xl border border-border shadow-xs flex flex-col items-center justify-center min-h-[220px] text-center"
      >
        <Calendar className="w-8 h-8 text-muted-foreground/50 mb-2" />
        <h4 className="font-bold text-sm text-foreground">No Historical Sales Data</h4>
        <p className="text-xs text-muted-foreground mt-1">
          7-day sales trend will display once production orders are processed.
        </p>
      </div>
    );
  }

  return (
    <div
      id="daily-sales-trend-card"
      className="p-6 bg-card text-card-foreground rounded-3xl border border-border shadow-xs space-y-5"
    >
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-base sm:text-lg text-foreground flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-primary" />
              <span>Daily Sales Trend ({rangeLabel})</span>
            </h3>
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-semibold">
              <Sparkles className="w-3 h-3" />
              Daily Telemetry
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Historical revenue pacing, order throughput, and daily ticket trends
          </p>
        </div>

        {/* View Mode & Compare Toggle Controls */}
        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {onToggleCompare && (
            <button
              type="button"
              id="trend-compare-toggle-btn"
              onClick={onToggleCompare}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                isCompareEnabled
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-muted/60 text-muted-foreground hover:text-foreground border-border hover:bg-muted'
              }`}
              title={
                isCompareEnabled
                  ? `Comparing with ${previousPeriodLabel}. Click to disable comparison.`
                  : `Compare ${rangeLabel} with ${previousPeriodLabel}`
              }
              aria-pressed={isCompareEnabled}
            >
              <GitCompare className="w-3.5 h-3.5" />
              <span>Compare</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[9px] font-mono uppercase font-bold ${
                  isCompareEnabled ? 'bg-white/25 text-white' : 'bg-background/80 text-muted-foreground'
                }`}
              >
                {isCompareEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
          )}

          <div className="flex items-center bg-muted/60 p-1 rounded-2xl border border-border">
            <button
              type="button"
              id="trend-view-sales-btn"
              onClick={() => setViewMode('sales')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                viewMode === 'sales'
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Sales ($)
            </button>
            <button
              type="button"
              id="trend-view-orders-btn"
              onClick={() => setViewMode('orders')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                viewMode === 'orders'
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Orders
            </button>
            <button
              type="button"
              id="trend-view-combined-btn"
              onClick={() => setViewMode('combined')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                viewMode === 'combined'
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Combined
            </button>
          </div>
        </div>
      </div>

      {/* Comparison Legend & Summary Banner */}
      {isCompareEnabled && previousPeriodTrends && previousPeriodTrends.length > 0 && (
        <div
          id="compare-period-legend-banner"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-2xl bg-indigo-500/10 dark:bg-indigo-500/15 border border-indigo-500/20 text-xs"
        >
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-1.5 font-medium">
              <span className="w-3 h-3 rounded-full bg-primary inline-block" />
              <span className="text-foreground font-bold">Current Period:</span>
              <span className="text-muted-foreground">{rangeLabel}</span>
            </div>
            <div className="flex items-center gap-1.5 font-medium">
              <span className="w-4 h-0.5 border-b-2 border-dashed border-slate-400 inline-block" />
              <span className="text-foreground font-bold">Previous Period:</span>
              <span className="text-muted-foreground">{previousPeriodLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-[11px] font-mono font-bold self-start sm:self-auto">
            <span
              className={`px-2 py-0.5 rounded-md ${
                stats.salesChangePct >= 0
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              Revenue: {stats.salesChangePct >= 0 ? '+' : ''}{stats.salesChangePct.toFixed(1)}%
            </span>
            <span
              className={`px-2 py-0.5 rounded-md ${
                stats.ordersChangePct >= 0
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              Orders: {stats.ordersChangePct >= 0 ? '+' : ''}{stats.ordersChangePct.toFixed(1)}%
            </span>
          </div>
        </div>
      )}

      {/* KPI Highlights Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-muted/30 rounded-2xl border border-border/60">
        <div className="space-y-0.5">
          <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1">
            <DollarSign className="w-3 h-3 text-primary" />
            Total Sales
          </span>
          <p className="text-base sm:text-lg font-black text-foreground font-mono">
            {formatCurrency(stats.totalSales7d, currencyCode)}
          </p>
          {isCompareEnabled && stats.prevTotalSales > 0 && (
            <p className="text-[10px] text-muted-foreground font-mono flex items-center gap-1">
              <span>vs prior: {formatCurrency(stats.prevTotalSales, currencyCode)}</span>
              <span
                className={`font-bold ${
                  stats.salesChangePct >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                ({stats.salesChangePct >= 0 ? '+' : ''}{stats.salesChangePct.toFixed(1)}%)
              </span>
            </p>
          )}
        </div>

        <div className="space-y-0.5">
          <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1">
            <ShoppingBag className="w-3 h-3 text-secondary" />
            Total Orders
          </span>
          <p className="text-base sm:text-lg font-black text-foreground font-mono">
            {stats.totalOrders7d}{' '}
            <span className="text-xs font-normal text-muted-foreground">orders</span>
          </p>
          {isCompareEnabled && stats.prevTotalOrders > 0 && (
            <p className="text-[10px] text-muted-foreground font-mono flex items-center gap-1">
              <span>vs prior: {stats.prevTotalOrders}</span>
              <span
                className={`font-bold ${
                  stats.ordersChangePct >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                ({stats.ordersChangePct >= 0 ? '+' : ''}{stats.ordersChangePct.toFixed(1)}%)
              </span>
            </p>
          )}
        </div>

        <div className="space-y-0.5">
          <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1">
            <BarChart3 className="w-3 h-3 text-muted-foreground" />
            Daily Average
          </span>
          <p className="text-base sm:text-lg font-black text-foreground font-mono">
            {formatCurrency(stats.avgDailySales, currencyCode)}
          </p>
          {isCompareEnabled && stats.prevAvgDailySales > 0 && (
            <p className="text-[10px] text-muted-foreground font-mono">
              vs prior: {formatCurrency(stats.prevAvgDailySales, currencyCode)}
            </p>
          )}
        </div>

        <div className="space-y-0.5">
          <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1">
            <Calendar className="w-3 h-3 text-amber-500" />
            Peak Day
          </span>
          <div className="flex items-baseline gap-1.5">
            <p className="text-sm font-bold text-foreground">
              {stats.peakDay ? stats.peakDay.dayName : '-'}
            </p>
            {stats.peakDay && (
              <span className="text-[11px] font-mono text-muted-foreground">
                ({formatCurrency(stats.peakDay.totalSales, currencyCode)})
              </span>
            )}
          </div>
          {isCompareEnabled && (
            <p className="text-[10px] text-muted-foreground">
              {rangeLabel}
            </p>
          )}
        </div>
      </div>

      {/* Main Recharts Visualization Canvas */}
      <div id="daily-sales-chart-container" className="w-full h-[270px] pt-2">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
            <defs>
              <linearGradient id="salesTrendGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.35} />
                <stop offset="95%" stopColor="var(--primary)" stopOpacity={0.0} />
              </linearGradient>
              <linearGradient id="ordersBarGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--secondary)" stopOpacity={0.9} />
                <stop offset="100%" stopColor="var(--secondary)" stopOpacity={0.5} />
              </linearGradient>
            </defs>

            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="currentColor"
              className="text-border/60"
            />

            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              minTickGap={16}
              tick={{ fontSize: 11, fill: 'currentColor' }}
              className="text-muted-foreground font-medium"
              dy={8}
            />

            <YAxis
              yAxisId="sales"
              orientation="left"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: 'currentColor' }}
              className="text-muted-foreground font-mono"
              tickFormatter={(val) => {
                if (val >= 1000) return `${(val / 1000).toFixed(1)}k`;
                return `${val}`;
              }}
            />

            {(viewMode === 'orders' || viewMode === 'combined') && (
              <YAxis
                yAxisId="orders"
                orientation="right"
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: 'currentColor' }}
                className="text-muted-foreground font-mono"
              />
            )}

            <Tooltip
              content={
                <CustomChartTooltip
                  currencyCode={currencyCode}
                  formatCurrency={formatCurrency}
                  isCompareEnabled={isCompareEnabled}
                />
              }
            />

            {/* Sales Area Chart (Current Period) */}
            {(viewMode === 'sales' || viewMode === 'combined') && (
              <Area
                yAxisId="sales"
                type="monotone"
                dataKey="totalSales"
                name="Current Sales"
                stroke="var(--primary)"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#salesTrendGradient)"
                activeDot={{
                  r: 5,
                  fill: 'var(--primary)',
                  stroke: 'var(--card)',
                  strokeWidth: 2,
                }}
              />
            )}

            {/* Previous Period Sales Overlay (Dashed Line) */}
            {isCompareEnabled && (viewMode === 'sales' || viewMode === 'combined') && (
              <Line
                yAxisId="sales"
                type="monotone"
                dataKey="prevTotalSales"
                name="Prior Period Sales"
                stroke="#94a3b8"
                strokeWidth={2}
                strokeDasharray="5 5"
                dot={{ r: 3, fill: '#94a3b8' }}
                activeDot={{
                  r: 5,
                  fill: '#64748b',
                  stroke: 'var(--card)',
                  strokeWidth: 2,
                }}
              />
            )}

            {/* Orders Bars (Current Period) */}
            {(viewMode === 'orders' || viewMode === 'combined') && (
              <Bar
                yAxisId="orders"
                dataKey="orderCount"
                name="Current Orders"
                fill="url(#ordersBarGradient)"
                radius={[6, 6, 0, 0]}
                maxBarSize={viewMode === 'combined' ? 24 : 36}
              />
            )}

            {/* In orders mode, add subtle trend line */}
            {viewMode === 'orders' && (
              <Line
                yAxisId="orders"
                type="monotone"
                dataKey="orderCount"
                name="Current Orders Trend"
                stroke="var(--secondary)"
                strokeWidth={2}
                dot={{ r: 3, fill: 'var(--secondary)' }}
              />
            )}

            {/* Previous Period Orders Overlay (Dashed Line) */}
            {isCompareEnabled && (viewMode === 'orders' || viewMode === 'combined') && (
              <Line
                yAxisId="orders"
                type="monotone"
                dataKey="prevOrderCount"
                name="Prior Period Orders"
                stroke="#f59e0b"
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={{ r: 3, fill: '#f59e0b' }}
                activeDot={{
                  r: 5,
                  fill: '#d97706',
                  stroke: 'var(--card)',
                  strokeWidth: 2,
                }}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Footer Notes & Today's Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border/50 gap-2">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span>Live data refreshed with each completed transaction</span>
        </div>

        <div className="flex items-center gap-2">
          <span>Today vs Period Avg:</span>
          <span
            className={`font-bold flex items-center gap-0.5 ${
              stats.growthVsAvg >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {stats.growthVsAvg >= 0 ? (
              <ArrowUpRight className="w-3.5 h-3.5" />
            ) : (
              <ArrowDownRight className="w-3.5 h-3.5" />
            )}
            {Math.abs(stats.growthVsAvg).toFixed(1)}%
          </span>
        </div>
      </div>
    </div>
  );
};
