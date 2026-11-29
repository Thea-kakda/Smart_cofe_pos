import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { ProductionMetrics, TopSellingProduct } from '../../types/metrics';
import { metricsApi } from '../../lib/api/api-client';
import { useStore } from '../../contexts/StoreContext';
import { useLocale } from '../../lib/i18n/locale-provider';
import {
  Clock,
  Flame,
  CheckCircle2,
  TrendingUp,
  Coffee,
  Utensils,
  Cake,
  RefreshCw,
  ShoppingBag,
  Timer,
  DollarSign,
  Store,
  Download,
  FileText,
  FileCode,
  Loader2,
  GitCompare,
  Printer,
  Users,
  Sparkles,
  ChevronDown,
  UserCheck,
} from 'lucide-react';
import { DailySalesTrendsCard } from './DailySalesTrendsCard';
import { PerformanceAlertsSection } from './PerformanceAlertsSection';
import { TopSellingProductsTable } from './TopSellingProductsTable';
import { ShiftPrintReportModal } from './ShiftPrintReportModal';
import { StaffShiftPlanner } from './StaffShiftPlanner';
import { InventoryPredictionSection } from './InventoryPredictionSection';
import { SmartInventoryForecastingCard } from './SmartInventoryForecastingCard';
import { StaffAttendanceShiftLogs } from './StaffAttendanceShiftLogs';
import { DateRangePicker, DateRange, getPresetDateRange } from './DateRangePicker';
import { TrendIndicator } from './TrendIndicator';
import { DescriptiveTooltip } from '../common/DescriptiveTooltip';
import { generateProductionPdf } from '../../lib/generateProductionPdf';

export const ProductionMonitorDashboard: React.FC = () => {
  const { activeStore } = useStore();
  const { formatCurrency, resolveText, t } = useLocale();

  const [dashboardView, setDashboardView] = useState<'analytics' | 'inventory' | 'planner' | 'attendance'>('analytics');
  const [isExportMenuOpen, setIsExportMenuOpen] = useState<boolean>(false);
  const exportMenuRef = React.useRef<HTMLDivElement>(null);
  const [metrics, setMetrics] = useState<ProductionMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date>(() => new Date());
  const [secondsUntilNextRefresh, setSecondsUntilNextRefresh] = useState(30);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [dateRange, setDateRange] = useState<DateRange>(() => getPresetDateRange('7d'));
  const [isCompareEnabled, setIsCompareEnabled] = useState<boolean>(false);
  const [topProducts, setTopProducts] = useState<TopSellingProduct[]>([]);
  const [isLoadingTopProducts, setIsLoadingTopProducts] = useState<boolean>(false);

  const fetchTopProducts = useCallback(async () => {
    setIsLoadingTopProducts(true);
    try {
      const res = await metricsApi.getTopSellingProducts(
        dateRange.startDate,
        dateRange.endDate,
        activeStore.id,
        5
      );
      setTopProducts(res.data);
    } catch (err) {
      console.error('Failed to load top selling products', err);
    } finally {
      setIsLoadingTopProducts(false);
    }
  }, [dateRange.startDate, dateRange.endDate, activeStore.id]);

  const fetchMetrics = useCallback(async (isBackground = false) => {
    if (!isBackground) {
      setIsRefreshing(true);
    }
    try {
      const res = await metricsApi.getProductionMetrics(activeStore.id);
      setMetrics(res.data);
      // Synchronously refresh top selling products for the selected date range
      const topRes = await metricsApi.getTopSellingProducts(
        dateRange.startDate,
        dateRange.endDate,
        activeStore.id,
        5
      );
      setTopProducts(topRes.data);
      setLastRefreshedAt(new Date());
      setSecondsUntilNextRefresh(30);
    } catch (err) {
      console.error('Failed to load production metrics', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [activeStore.id, dateRange.startDate, dateRange.endDate]);

  useEffect(() => {
    fetchTopProducts();
  }, [fetchTopProducts]);

  useEffect(() => {
    // Initial fetch
    fetchMetrics();

    // Automated polling every 30 seconds. There is no mock event stream in the
    // production build; aggregated metrics have no realtime channel and remain a
    // BACKEND_API_GAP (metricsApi.getProductionMetrics), so polling is the only
    // refresh path once that endpoint exists.
    const pollingInterval = setInterval(() => {
      fetchMetrics(true);
    }, 30000);

    // Second-by-second countdown for the auto-refresh indicator
    const countdownInterval = setInterval(() => {
      setSecondsUntilNextRefresh((prev) => (prev <= 1 ? 30 : prev - 1));
    }, 1000);

    return () => {
      clearInterval(pollingInterval);
      clearInterval(countdownInterval);
    };
  }, [fetchMetrics]);

  const currencyCode = activeStore.currencyCode || metrics?.currencyCode || 'USD';

  const todayTrend = useMemo(() => {
    if (!metrics?.dailySalesTrends || metrics.dailySalesTrends.length === 0) return null;
    return (
      metrics.dailySalesTrends.find((d) => d.dayName === 'Today') ||
      metrics.dailySalesTrends[metrics.dailySalesTrends.length - 1]
    );
  }, [metrics?.dailySalesTrends]);

  const totalOrdersToday = useMemo(() => {
    if (!metrics) return 0;
    if (metrics.totalOrdersToday !== undefined) return metrics.totalOrdersToday;
    if (todayTrend) return todayTrend.orderCount;
    return (
      metrics.completedTodayCount +
      metrics.waitingOrdersCount +
      metrics.preparingOrdersCount +
      metrics.readyOrdersCount
    );
  }, [metrics, todayTrend]);

  const revenueToday = useMemo(() => {
    if (!metrics) return 0;
    return metrics.totalRevenueToday;
  }, [metrics]);

  const avgTicket = useMemo(() => {
    return totalOrdersToday > 0 ? revenueToday / totalOrdersToday : 0;
  }, [revenueToday, totalOrdersToday]);

  const activeQueueCount = useMemo(() => {
    if (!metrics) return 0;
    return metrics.waitingOrdersCount + metrics.preparingOrdersCount + metrics.readyOrdersCount;
  }, [metrics]);

  const secondaryRevenueDisplay = useMemo<string | null>(() => {
    // BACKEND API GAP: no backend-computed converted revenue figure exists for this
    // analytics tile. Client-side FX math (Math.round(amount * rate)) is forbidden —
    // currency conversion must stay backend-authoritative — so we render nothing
    // until the metrics endpoint supplies a server-converted secondary amount.
    return null;
  }, []);

  const yesterdayTrend = useMemo(() => {
    if (!metrics?.dailySalesTrends || metrics.dailySalesTrends.length < 2) return null;
    return metrics.dailySalesTrends[metrics.dailySalesTrends.length - 2];
  }, [metrics?.dailySalesTrends]);

  // Percentage trend changes vs yesterday
  const revenueTrendPct = useMemo(() => {
    if (!yesterdayTrend || yesterdayTrend.totalSales <= 0) return 0;
    const pct = ((revenueToday - yesterdayTrend.totalSales) / yesterdayTrend.totalSales) * 100;
    return parseFloat(pct.toFixed(1));
  }, [revenueToday, yesterdayTrend]);

  const ordersTrendPct = useMemo(() => {
    if (!yesterdayTrend || yesterdayTrend.orderCount <= 0) return 0;
    const pct = ((totalOrdersToday - yesterdayTrend.orderCount) / yesterdayTrend.orderCount) * 100;
    return parseFloat(pct.toFixed(1));
  }, [totalOrdersToday, yesterdayTrend]);

  const completedOrdersTrendPct = useMemo(() => {
    if (!metrics) return 0;
    // BACKEND API GAP: no genuine "yesterday completed" figure is available; the
    // previous orderCount * 0.88 was fabricated. Stay flat until the metrics
    // endpoint returns a real historical completed count.
    return 0;
  }, [metrics, yesterdayTrend]);

  const avgPrepTimeTrendPct = useMemo(() => {
    if (!metrics) return 0;
    // BACKEND API GAP: no real "yesterday avg prep time" baseline exists; the
    // hard-coded 5.1 comparison was invented. Stay flat until the endpoint
    // returns a genuine comparison figure.
    return 0;
  }, [metrics]);

  const waitingQueueTrendPct = useMemo(() => {
    if (!metrics) return 0;
    // BACKEND API GAP: hard-coded yesterday-wait baseline (4) was fabricated.
    return 0;
  }, [metrics]);

  const preparingTrendPct = useMemo(() => {
    if (!metrics) return 0;
    // BACKEND API GAP: hard-coded yesterday-preparing baseline (3) was fabricated.
    return 0;
  }, [metrics]);

  const readyPickupTrendPct = useMemo(() => {
    if (!metrics) return 0;
    // BACKEND API GAP: hard-coded yesterday-ready baseline (2) was fabricated.
    return 0;
  }, [metrics]);

  const minDateAvailable = useMemo(() => {
    if (!metrics?.dailySalesTrends || metrics.dailySalesTrends.length === 0) return undefined;
    return metrics.dailySalesTrends[0].date;
  }, [metrics?.dailySalesTrends]);

  const maxDateAvailable = useMemo(() => {
    if (!metrics?.dailySalesTrends || metrics.dailySalesTrends.length === 0) return undefined;
    return metrics.dailySalesTrends[metrics.dailySalesTrends.length - 1].date;
  }, [metrics?.dailySalesTrends]);

  const { filteredSalesTrends, previousPeriodTrends, previousPeriodLabel } = useMemo(() => {
    if (!metrics?.dailySalesTrends || metrics.dailySalesTrends.length === 0) {
      return {
        filteredSalesTrends: [],
        previousPeriodTrends: [],
        previousPeriodLabel: 'Previous Period',
      };
    }

    const all = metrics.dailySalesTrends;
    const startIndex = all.findIndex((item) => item.date >= dateRange.startDate);
    let endIndex = all.findIndex((item) => item.date > dateRange.endDate);
    if (endIndex === -1) endIndex = all.length;

    const current = all.slice(Math.max(0, startIndex), endIndex);
    const count = current.length;

    let previous: typeof all = [];
    let prevLabel = '';
    if (count > 0 && startIndex > 0) {
      const prevStartIndex = Math.max(0, startIndex - count);
      previous = all.slice(prevStartIndex, startIndex);
      if (previous.length > 0) {
        prevLabel = `${previous[0].label} – ${previous[previous.length - 1].label}`;
      }
    }

    const descriptivePrevLabel =
      dateRange.preset === '7d'
        ? `7 Days Prior (${prevLabel || 'Previous 7 Days'})`
        : dateRange.preset === '14d'
        ? `14 Days Prior (${prevLabel || 'Previous 14 Days'})`
        : dateRange.preset === '30d'
        ? `30 Days Prior (${prevLabel || 'Previous 30 Days'})`
        : prevLabel
        ? `Prior Period (${prevLabel})`
        : 'Previous Period';

    return {
      filteredSalesTrends: current,
      previousPeriodTrends: previous,
      previousPeriodLabel: descriptivePrevLabel,
    };
  }, [metrics?.dailySalesTrends, dateRange.startDate, dateRange.endDate, dateRange.preset]);

  const handleDownloadReport = useCallback(() => {
    if (!metrics) return;

    const escapeCsv = (val: string | number | null | undefined): string => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const storeName = resolveText(activeStore.name);
    const nowIso = new Date().toISOString();

    const lines: string[] = [
      '=== STORE PRODUCTION & ANALYTICS REPORT ===',
      `Store Code,${escapeCsv(activeStore.code)}`,
      `Store Name,${escapeCsv(storeName)}`,
      `Report Generated At,${escapeCsv(nowIso)}`,
      `Store Currency,${escapeCsv(currencyCode)}`,
      `Selected Period,${escapeCsv(dateRange.label)} (${escapeCsv(dateRange.startDate)} to ${escapeCsv(dateRange.endDate)})`,
      '',
      '=== TODAY SUMMARY KPIS ===',
      'Metric,Value,Unit',
      `Total Orders Today,${totalOrdersToday},orders`,
      `Total Revenue Today,${revenueToday.toFixed(2)},${currencyCode}`,
      `Average Preparation Time,${metrics.avgPrepTimeMinutes},minutes`,
      `Average Ticket,${avgTicket.toFixed(2)},${currencyCode}`,
      `Revenue Trend vs Yesterday,${revenueTrendPct >= 0 ? '+' : ''}${revenueTrendPct}%,percentage`,
      `Orders Trend vs Yesterday,${ordersTrendPct >= 0 ? '+' : ''}${ordersTrendPct}%,percentage`,
      `Avg Prep Time Trend vs Yesterday,${avgPrepTimeTrendPct >= 0 ? '+' : ''}${avgPrepTimeTrendPct}%,percentage`,
      `Waiting in Queue,${metrics.waitingOrdersCount},orders`,
      `Currently Preparing,${metrics.preparingOrdersCount},orders`,
      `Ready for Pickup,${metrics.readyOrdersCount},orders`,
      `Completed Orders Today,${metrics.completedTodayCount},orders`,
      `Cancelled Orders Today,${metrics.cancelledTodayCount},orders`,
      `Delayed Orders Count,${metrics.delayedOrdersCount},orders`,
      `Oldest Waiting Order Time,${metrics.oldestWaitingMinutes},minutes`,
      '',
      `=== SALES & ORDER TRENDS (${escapeCsv(dateRange.label).replace(/"/g, '')}) ===`,
      'Date,Day,Orders,Total Sales,Average Ticket',
    ];

    const trendsToExport = filteredSalesTrends.length > 0 ? filteredSalesTrends : metrics.dailySalesTrends;
    if (trendsToExport && trendsToExport.length > 0) {
      trendsToExport.forEach((trend) => {
        lines.push(
          [
            escapeCsv(trend.date),
            escapeCsv(trend.dayName),
            trend.orderCount,
            trend.totalSales.toFixed(2),
            trend.averageTicket.toFixed(2),
          ].join(',')
        );
      });
    } else {
      lines.push('No historical sales trend records available for selected period');
    }

    if (isCompareEnabled && previousPeriodTrends && previousPeriodTrends.length > 0) {
      lines.push('');
      lines.push(`=== PREVIOUS PERIOD COMPARISON (${escapeCsv(previousPeriodLabel).replace(/"/g, '')}) ===`);
      lines.push('Date,Day,Orders,Total Sales,Average Ticket');
      previousPeriodTrends.forEach((trend) => {
        lines.push(
          [
            escapeCsv(trend.date),
            escapeCsv(trend.dayName),
            trend.orderCount,
            trend.totalSales.toFixed(2),
            trend.averageTicket.toFixed(2),
          ].join(',')
        );
      });
    }

    lines.push('');
    lines.push('=== PRODUCTION STATION LOADS ===');
    lines.push('Station,Waiting Count,Preparing Count,Avg Prep Time (min),Staff Assigned');

    const stations = ['BARISTA', 'KITCHEN', 'BAKERY'] as const;
    stations.forEach((stationKey) => {
      const load = metrics.stationLoads[stationKey];
      if (load) {
        lines.push(
          [
            escapeCsv(stationKey),
            load.waitingCount,
            load.preparingCount,
            load.avgPrepMinutes,
            load.staffAssignedCount,
          ].join(',')
        );
      }
    });

    if (topProducts && topProducts.length > 0) {
      lines.push('');
      lines.push(`=== TOP SELLING PRODUCTS (${escapeCsv(dateRange.label).replace(/"/g, '')}) ===`);
      lines.push('Rank,Product Name,SKU,Station,Units Sold,Unit Price,Total Revenue,Top 5 Volume Share');
      topProducts.forEach((prod, idx) => {
        lines.push(
          [
            idx + 1,
            escapeCsv(resolveText(prod.name)),
            escapeCsv(prod.sku),
            escapeCsv(prod.station),
            prod.quantitySold,
            prod.basePrice.toFixed(2),
            prod.totalRevenue.toFixed(2),
            `${prod.percentageOfTopSold.toFixed(1)}%`,
          ].join(',')
        );
      });
    }

    // Performance Alerts (>20% deviation from 30-day monthly daily average)
    if (metrics.dailySalesTrends && metrics.dailySalesTrends.length > 0) {
      const thirtyDays = metrics.dailySalesTrends.slice(-30);
      const total30d = thirtyDays.reduce((sum, d) => sum + d.totalSales, 0);
      const monthlyAvg = thirtyDays.length > 0 ? total30d / thirtyDays.length : 0;

      if (monthlyAvg > 0) {
        const flaggedDays = trendsToExport.filter((d) => {
          const dev = Math.abs(((d.totalSales - monthlyAvg) / monthlyAvg) * 100);
          return dev >= 20;
        });

        if (flaggedDays.length > 0) {
          lines.push('');
          lines.push(`=== PERFORMANCE ALERTS (>20% DEVIATION FROM 30-DAY MONTHLY AVG: ${monthlyAvg.toFixed(2)}) ===`);
          lines.push('Date,Day,Actual Sales,Benchmark Avg,Order Count,Avg Ticket,Deviation (%),Classification');
          flaggedDays.forEach((d) => {
            const devPct = ((d.totalSales - monthlyAvg) / monthlyAvg) * 100;
            lines.push(
              [
                escapeCsv(d.date),
                escapeCsv(d.dayName),
                d.totalSales.toFixed(2),
                monthlyAvg.toFixed(2),
                d.orderCount,
                d.averageTicket.toFixed(2),
                `${devPct > 0 ? '+' : ''}${devPct.toFixed(1)}%`,
                devPct > 0 ? 'DEMAND SURGE' : 'SALES SLUMP',
              ].join(',')
            );
          });
        }
      }
    }

    const csvContent = lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeDate = nowIso.slice(0, 10);
    link.setAttribute('href', url);
    link.setAttribute('download', `production-report-${activeStore.code.toLowerCase()}-${safeDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [
    activeStore,
    currencyCode,
    metrics,
    resolveText,
    revenueToday,
    totalOrdersToday,
    avgTicket,
    revenueTrendPct,
    ordersTrendPct,
    avgPrepTimeTrendPct,
    dateRange,
    filteredSalesTrends,
    isCompareEnabled,
    previousPeriodTrends,
    previousPeriodLabel,
    topProducts,
  ]);

  const handleDownloadPdf = useCallback(async () => {
    if (!metrics) return;
    setIsGeneratingPdf(true);
    try {
      generateProductionPdf({
        metrics,
        activeStore,
        dateRange: {
          startDate: dateRange.startDate,
          endDate: dateRange.endDate,
          label: dateRange.label,
        },
        filteredSalesTrends,
        trendsPct: {
          revenueTrendPct,
          ordersTrendPct,
          avgPrepTimeTrendPct,
          waitingQueueTrendPct,
          preparingTrendPct,
          readyPickupTrendPct,
          completedOrdersTrendPct,
        },
        revenueToday,
        totalOrdersToday,
        avgTicket,
        secondaryRevenueDisplay,
      });
    } catch (err) {
      console.error('Failed to generate PDF summary', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  }, [
    metrics,
    activeStore,
    dateRange,
    filteredSalesTrends,
    revenueTrendPct,
    ordersTrendPct,
    avgPrepTimeTrendPct,
    waitingQueueTrendPct,
    preparingTrendPct,
    readyPickupTrendPct,
    completedOrdersTrendPct,
    revenueToday,
    totalOrdersToday,
    avgTicket,
    secondaryRevenueDisplay,
  ]);

  // Click-outside listener to close export menu
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleDownloadJson = useCallback(() => {
    if (!metrics) return;
    const nowIso = new Date().toISOString();
    const safeDate = nowIso.slice(0, 10);

    const jsonData = {
      metadata: {
        system: 'SMART Coffee & Bakery POS and Production Display',
        description: 'Complete Production Monitor Telemetry & Analytics Backup',
        exportedAt: nowIso,
        store: {
          id: activeStore.id,
          code: activeStore.code,
          name: activeStore.name,
          currency: activeStore.currencyCode,
          taxRatePercent: activeStore.taxRatePercent,
        },
        activeDateRange: {
          startDate: dateRange.startDate,
          endDate: dateRange.endDate,
          label: dateRange.label,
        },
      },
      telemetryKPIs: {
        waitingOrdersCount: metrics.waitingOrdersCount,
        preparingOrdersCount: metrics.preparingOrdersCount,
        readyOrdersCount: metrics.readyOrdersCount,
        completedTodayCount: metrics.completedTodayCount,
        cancelledTodayCount: metrics.cancelledTodayCount,
        totalOrdersToday,
        totalRevenueToday: revenueToday,
        averageTicket: avgTicket,
        averagePrepTimeMinutes: metrics.avgPrepTimeMinutes,
        oldestWaitingMinutes: metrics.oldestWaitingMinutes,
        delayedOrdersCount: metrics.delayedOrdersCount,
        trendsPercentages: {
          revenueTrendPct,
          ordersTrendPct,
          avgPrepTimeTrendPct,
          waitingQueueTrendPct,
          preparingTrendPct,
          readyPickupTrendPct,
          completedOrdersTrendPct,
        },
      },
      stationLoads: metrics.stationLoads,
      dailySalesTrends: filteredSalesTrends,
      comparisonPeriod: isCompareEnabled
        ? {
            label: previousPeriodLabel,
            trends: previousPeriodTrends,
          }
        : null,
      topSellingProducts: topProducts.map((p) => ({
        productId: p.productId,
        sku: p.sku,
        name: resolveText(p.name),
        station: p.station,
        quantitySold: p.quantitySold,
        unitPrice: p.basePrice,
        totalRevenue: p.totalRevenue,
        volumeSharePercentage: p.percentageOfTopSold,
      })),
    };

    const jsonContent = JSON.stringify(jsonData, null, 2);
    const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `production-backup-${activeStore.code.toLowerCase()}-${safeDate}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [
    metrics,
    activeStore,
    dateRange,
    revenueToday,
    totalOrdersToday,
    avgTicket,
    revenueTrendPct,
    ordersTrendPct,
    avgPrepTimeTrendPct,
    waitingQueueTrendPct,
    preparingTrendPct,
    readyPickupTrendPct,
    completedOrdersTrendPct,
    filteredSalesTrends,
    isCompareEnabled,
    previousPeriodLabel,
    previousPeriodTrends,
    topProducts,
    resolveText,
  ]);

  if (!metrics) {
    // BACKEND API GAP: metricsApi.getProductionMetrics throws BackendGapError
    // (no aggregated metrics endpoint yet). Render an explicit unavailable state
    // instead of a silent blank or fabricated KPIs.
    return (
      <div className="flex items-start justify-center py-16 px-4">
        <div className="max-w-md w-full text-center space-y-3 rounded-3xl border border-border bg-card p-8 shadow-xs">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-muted flex items-center justify-center">
            <Timer className="w-6 h-6 text-muted-foreground" />
          </div>
          <h2 className="font-display font-black text-lg text-foreground">{t('production.gapTitle', 'Production analytics unavailable')}</h2>
          <p className="text-sm text-muted-foreground">
            {t('production.gapBody', 'Aggregated production metrics, staff attendance, labor hours and inventory forecasting have no backend endpoint yet (BACKEND API GAP). Nothing here is fabricated — this panel will populate once the metrics API is available.')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Banner & Header */}
      <div className="p-5 bg-card text-card-foreground rounded-3xl border border-border shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-display font-black text-2xl text-foreground">Production Monitor</h2>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Live Telemetry
            </span>
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-muted/80 text-muted-foreground text-xs font-medium border border-border/70"
              title="Automatically refreshes every 30 seconds or upon realtime order updates"
            >
              <Timer className="w-3 h-3 text-primary shrink-0" />
              <span>Auto-refresh in <strong className="font-mono text-foreground font-semibold">{secondsUntilNextRefresh}s</strong></span>
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Store: <strong className="text-foreground">{activeStore.code}</strong> • 30s auto-polling active • Last updated: <span className="font-mono font-medium text-foreground">{lastRefreshedAt.toLocaleTimeString()}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {/* Unified Export Dropdown Menu */}
          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              id="export-dropdown-btn"
              onClick={() => setIsExportMenuOpen(!isExportMenuOpen)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              aria-label="Open Export Options Menu"
              aria-expanded={isExportMenuOpen}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-150 ${isExportMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {isExportMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-card text-card-foreground border border-border shadow-xl py-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                <div className="px-3 py-1 text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                  Export Operations Data
                </div>

                {/* CSV Option */}
                <button
                  type="button"
                  id="download-report-btn"
                  onClick={() => {
                    handleDownloadReport();
                    setIsExportMenuOpen(false);
                  }}
                  className="w-full flex items-start gap-2.5 px-3 py-2 text-left hover:bg-muted/70 transition-colors cursor-pointer text-xs"
                >
                  <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-foreground">Download CSV Report</div>
                    <div className="text-[10px] text-muted-foreground">Granular records for Excel or Google Sheets</div>
                  </div>
                </button>

                {/* PDF Option */}
                <button
                  type="button"
                  id="download-pdf-btn"
                  onClick={() => {
                    handleDownloadPdf();
                    setIsExportMenuOpen(false);
                  }}
                  disabled={isGeneratingPdf}
                  className="w-full flex items-start gap-2.5 px-3 py-2 text-left hover:bg-muted/70 transition-colors cursor-pointer text-xs disabled:opacity-50"
                >
                  {isGeneratingPdf ? (
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0 mt-0.5" />
                  ) : (
                    <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-bold text-foreground">{isGeneratingPdf ? 'Generating PDF...' : 'Download PDF Document'}</div>
                    <div className="text-[10px] text-muted-foreground">Executive printable A4 summary with charts</div>
                  </div>
                </button>

                {/* JSON Option */}
                <button
                  type="button"
                  id="download-json-btn"
                  onClick={() => {
                    handleDownloadJson();
                    setIsExportMenuOpen(false);
                  }}
                  className="w-full flex items-start gap-2.5 px-3 py-2 text-left hover:bg-muted/70 transition-colors cursor-pointer text-xs"
                >
                  <FileCode className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-foreground">Download Full JSON</div>
                    <div className="text-[10px] text-muted-foreground">Machine-readable backup & developer analytics</div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <DescriptiveTooltip
            title="Print Shift-End Operations Report"
            badge="Print"
            description="Generates an instant print-ready physical report optimized for 80mm POS thermal roll receipt printers or standard A4 office printers for quick shift handover and audit."
            side="bottom"
            align="center"
          >
            <button
              type="button"
              id="open-shift-print-dialog-btn"
              onClick={() => setIsPrintModalOpen(true)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 text-white text-xs font-bold shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              aria-label="Open Shift-End Physical Reporting & Print Dialog"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Shift Report</span>
            </button>
          </DescriptiveTooltip>

          <button
            type="button"
            id="refresh-metrics-btn"
            onClick={() => fetchMetrics(false)}
            disabled={isRefreshing}
            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-muted/60 hover:bg-muted text-foreground text-xs font-bold border border-border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer disabled:opacity-60"
            title={`Manual Refresh (Last updated: ${lastRefreshedAt.toLocaleTimeString()})`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-primary' : ''}`} />
            <span>{isRefreshing ? 'Refreshing...' : t('action.refresh')}</span>
          </button>
        </div>
      </div>

      {/* Sub-Header View Switcher: Operations Telemetry vs AI Inventory Prediction vs Staff Shift Planner */}
      <div className="flex items-center justify-between gap-3 flex-wrap border-b border-border pb-2">
        <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-muted/60 border border-border flex-wrap">
          <button
            type="button"
            id="tab-operations-telemetry"
            onClick={() => setDashboardView('analytics')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              dashboardView === 'analytics'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Operations Telemetry</span>
          </button>
          <button
            type="button"
            id="tab-ai-inventory-prediction"
            onClick={() => setDashboardView('inventory')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              dashboardView === 'inventory'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
            <span>AI Inventory Prediction</span>
            <span className="px-1.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
              Smart Reorder
            </span>
          </button>
          <button
            type="button"
            id="tab-staff-shift-planner"
            onClick={() => setDashboardView('planner')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              dashboardView === 'planner'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-indigo-500" />
            <span>Staff Shift Planner</span>
            <span className="px-1.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
              Peak Coverage
            </span>
          </button>
          <button
            type="button"
            id="tab-staff-attendance-logs"
            onClick={() => setDashboardView('attendance')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              dashboardView === 'attendance'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>Attendance & Shift Logs</span>
            <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
              Payroll
            </span>
          </button>
        </div>

        {dashboardView === 'analytics' ? (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              id="open-attendance-logs-btn"
              onClick={() => setDashboardView('attendance')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-bold transition-colors cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Attendance & Payroll →</span>
            </button>
            <button
              type="button"
              id="open-inventory-prediction-btn"
              onClick={() => setDashboardView('inventory')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-bold transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Inventory Advisor →</span>
            </button>
            <button
              type="button"
              id="open-shift-planner-btn"
              onClick={() => setDashboardView('planner')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-muted/60 hover:bg-muted text-foreground text-xs font-bold transition-colors cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Shift Planner →</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setDashboardView('analytics')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-muted/60 hover:bg-muted text-foreground text-xs font-bold transition-colors cursor-pointer"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>← Back to Operations Telemetry</span>
          </button>
        )}
      </div>

      {dashboardView === 'planner' ? (
        <StaffShiftPlanner
          onReturnToTelemetry={() => setDashboardView('analytics')}
          onNavigateToAttendance={() => setDashboardView('attendance')}
        />
      ) : dashboardView === 'inventory' ? (
        <InventoryPredictionSection
          salesTrends={metrics.dailySalesTrends}
          topProducts={topProducts}
          onReturnToTelemetry={() => setDashboardView('analytics')}
        />
      ) : dashboardView === 'attendance' ? (
        <StaffAttendanceShiftLogs
          onReturnToTelemetry={() => setDashboardView('analytics')}
          onNavigateToShiftPlanner={() => setDashboardView('planner')}
        />
      ) : (
        <>
      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Waiting Orders */}
        <div className="p-5 bg-card text-card-foreground rounded-2xl border border-border shadow-xs space-y-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-bold uppercase tracking-wider">{t('metrics.waiting')}</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-foreground">{metrics.waitingOrdersCount}</span>
            <span className="text-xs text-amber-600 dark:text-amber-400 font-semibold">orders</span>
          </div>
          <div className="flex items-center justify-between gap-1 flex-wrap pt-0.5">
            <TrendIndicator percentage={waitingQueueTrendPct} invertColors size="xs" />
            <p className="text-[11px] text-muted-foreground">Oldest: ~{metrics.oldestWaitingMinutes}m</p>
          </div>
        </div>

        {/* In Preparation */}
        <div className="p-5 bg-card text-card-foreground rounded-2xl border border-border shadow-xs space-y-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-bold uppercase tracking-wider">{t('metrics.inPrep')}</span>
            <Flame className="w-4 h-4 text-primary" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-primary">{metrics.preparingOrdersCount}</span>
            <span className="text-xs text-primary font-semibold">in progress</span>
          </div>
          <div className="flex items-center justify-between gap-1 flex-wrap pt-0.5">
            <TrendIndicator percentage={preparingTrendPct} size="xs" />
            <p className="text-[11px] text-muted-foreground">Avg prep: {metrics.avgPrepTimeMinutes}m</p>
          </div>
        </div>

        {/* Ready for Pickup */}
        <div className="p-5 bg-card text-card-foreground rounded-2xl border border-border shadow-xs space-y-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-bold uppercase tracking-wider">{t('metrics.readyForPickup')}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-emerald-600 dark:text-emerald-400">{metrics.readyOrdersCount}</span>
            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">at counter</span>
          </div>
          <div className="flex items-center justify-between gap-1 flex-wrap pt-0.5">
            <TrendIndicator percentage={readyPickupTrendPct} size="xs" />
            <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">Ready</p>
          </div>
        </div>

        {/* Daily Completed & Revenue */}
        <div className="p-5 bg-card text-card-foreground rounded-2xl border border-border shadow-xs space-y-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-bold uppercase tracking-wider">{t('metrics.completedToday')}</span>
            <TrendingUp className="w-4 h-4 text-foreground" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-foreground">{metrics.completedTodayCount}</span>
            <span className="text-xs text-muted-foreground font-semibold">done</span>
          </div>
          <div className="flex items-center justify-between gap-1 flex-wrap pt-0.5">
            <TrendIndicator percentage={completedOrdersTrendPct} size="xs" />
            <p className="text-[11px] text-foreground font-semibold">
              Rev: {formatCurrency(metrics.totalRevenueToday, metrics.currencyCode)}
            </p>
          </div>
        </div>
      </div>

      {/* Active Store Summary KPI Cards (Total Orders Today, Average Preparation Time, Revenue Today) */}
      <div id="production-summary-kpis" className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-sm text-foreground uppercase tracking-wider">
              {activeStore.code} Store Performance Today
            </h3>
            <span className="text-xs text-muted-foreground hidden sm:inline">
              ({resolveText(activeStore.name)})
            </span>
          </div>
          <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
            <Store className="w-3.5 h-3.5 text-primary" />
            <span>Active Store Telemetry</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* 1. Total Orders Today */}
          <div
            id="kpi-total-orders-today"
            className="p-5 bg-card text-card-foreground rounded-2xl border border-border shadow-xs space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                Total Orders Today
              </span>
              <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <ShoppingBag className="w-4 h-4" />
              </div>
            </div>

            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-3xl font-black text-foreground font-mono">
                {totalOrdersToday}
              </span>
              <span className="text-xs font-semibold text-muted-foreground">orders</span>
              <TrendIndicator percentage={ordersTrendPct} />
            </div>

            <div className="pt-2 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground">
              <span>
                <strong className="text-foreground font-semibold">{metrics.completedTodayCount}</strong> completed
              </span>
              <span>
                <strong className="text-foreground font-semibold">{activeQueueCount}</strong> in queue
              </span>
            </div>
          </div>

          {/* 2. Average Preparation Time */}
          <div
            id="kpi-avg-prep-time"
            className="p-5 bg-card text-card-foreground rounded-2xl border border-border shadow-xs space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                Average Preparation Time
              </span>
              <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Timer className="w-4 h-4" />
              </div>
            </div>

            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-3xl font-black text-foreground font-mono">
                {metrics.avgPrepTimeMinutes}
              </span>
              <span className="text-xs font-semibold text-muted-foreground">min / order</span>
              <TrendIndicator percentage={avgPrepTimeTrendPct} invertColors />
            </div>

            <div className="pt-2 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>Target &lt; 6.0 min</span>
              </span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                Optimal Speed
              </span>
            </div>
          </div>

          {/* 3. Revenue Today */}
          <div
            id="kpi-revenue-today"
            className="p-5 bg-card text-card-foreground rounded-2xl border border-border shadow-xs space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                Revenue Today
              </span>
              <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <DollarSign className="w-4 h-4" />
              </div>
            </div>

            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-3xl font-black text-foreground font-mono">
                {formatCurrency(revenueToday, currencyCode)}
              </span>
              <TrendIndicator percentage={revenueTrendPct} />
              {secondaryRevenueDisplay && (
                <span className="text-xs font-mono font-bold text-muted-foreground">
                  ({secondaryRevenueDisplay})
                </span>
              )}
            </div>

            <div className="pt-2 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Avg Ticket:{' '}
                <strong className="text-foreground font-semibold font-mono">
                  {formatCurrency(avgTicket, currencyCode)}
                </strong>
              </span>
              <span className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-mono font-bold text-muted-foreground uppercase">
                {currencyCode}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Sales Trends & Date Range Filtering (recharts) */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <DateRangePicker
            value={dateRange}
            onChange={setDateRange}
            minDate={minDateAvailable}
            maxDate={maxDateAvailable}
          />

          {/* Quick Compare Toggle Button */}
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <DescriptiveTooltip
              content={
                <div className="space-y-1 max-w-xs">
                  <p className="font-semibold text-foreground flex items-center gap-1">
                    <GitCompare className="w-3.5 h-3.5 text-indigo-500" />
                    Historical Period Comparison
                  </p>
                  <p className="text-muted-foreground text-[11px] leading-relaxed">
                    Overlays dashed trendlines from the immediate preceding period ({previousPeriodLabel}) against current performance to spot pacing shifts.
                  </p>
                </div>
              }
              side="left"
            >
              <button
                type="button"
                id="compare-period-toggle-btn"
                onClick={() => setIsCompareEnabled((prev) => !prev)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  isCompareEnabled
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-card text-muted-foreground hover:text-foreground border-border hover:bg-muted/50'
                }`}
                aria-pressed={isCompareEnabled}
              >
                <GitCompare className={`w-3.5 h-3.5 ${isCompareEnabled ? 'text-white' : 'text-muted-foreground'}`} />
                <span>Compare Prior Period</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                    isCompareEnabled
                      ? 'bg-white/25 text-white'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {isCompareEnabled ? 'ON' : 'OFF'}
                </span>
              </button>
            </DescriptiveTooltip>
          </div>
        </div>

        <DailySalesTrendsCard
          trends={filteredSalesTrends}
          currencyCode={metrics.currencyCode}
          rangeLabel={dateRange.label}
          isCompareEnabled={isCompareEnabled}
          onToggleCompare={() => setIsCompareEnabled((prev) => !prev)}
          previousPeriodTrends={previousPeriodTrends}
          previousPeriodLabel={previousPeriodLabel}
        />
      </div>

      {/* Performance Alerts (Highlighting days deviating by > 20% from monthly average) */}
      <PerformanceAlertsSection
        allDailyTrends={metrics.dailySalesTrends}
        activeRangeTrends={filteredSalesTrends}
        currencyCode={metrics.currencyCode}
        activeRangeLabel={dateRange.label}
      />

      {/* AI Inventory Reorder Prediction Quick-Access Banner */}
      <div className="p-4.5 rounded-3xl bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-card border border-indigo-500/20 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-black text-foreground flex items-center gap-2 flex-wrap">
              <span>AI Inventory Prediction & Reorder Advisor</span>
              <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold uppercase tracking-wider">
                Telemetry Grounded
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Forecast ingredient burn rates, identify imminent stockout bottlenecks, and generate 1-click supplier purchase orders.
            </p>
          </div>
        </div>

        <button
          type="button"
          id="open-inventory-prediction-cta-btn"
          onClick={() => setDashboardView('inventory')}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer self-start sm:self-auto shrink-0"
        >
          <Sparkles className="w-4 h-4" />
          <span>Launch Full AI Advisor →</span>
        </button>
      </div>

      {/* Smart Inventory Forecasting & Replenishment Policy Visualizer */}
      <SmartInventoryForecastingCard
        dailySalesTrends={metrics.dailySalesTrends}
        onNavigateToFullPredictions={() => setDashboardView('inventory')}
      />

      {/* Top Selling Products (Top 5 by Quantity Sold within Selected Date Range) */}
      <TopSellingProductsTable
        products={topProducts}
        currencyCode={metrics.currencyCode}
        rangeLabel={dateRange.label}
        isLoading={isLoadingTopProducts}
      />

      {/* Station Capacity & Load Breakdown */}
      <div className="space-y-3">
        <h3 className="font-bold text-base text-foreground">Production Station Loads</h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* BARISTA STATION */}
          <div className="p-5 bg-card text-card-foreground rounded-2xl border border-border shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                  <Coffee className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-foreground">Barista Station</h4>
                  <p className="text-[11px] text-muted-foreground">Coffee & Beverages</p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-200 text-xs font-bold">
                {metrics.stationLoads.BARISTA.waitingCount + metrics.stationLoads.BARISTA.preparingCount} items
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between text-muted-foreground">
                <span>Waiting in Queue:</span>
                <span className="font-bold text-foreground">{metrics.stationLoads.BARISTA.waitingCount} items</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Currently Brewing:</span>
                <span className="font-bold text-primary">{metrics.stationLoads.BARISTA.preparingCount} items</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Avg Cycle Time:</span>
                <span className="font-bold text-foreground">{metrics.stationLoads.BARISTA.avgPrepMinutes} mins</span>
              </div>
            </div>

            {/* Load bar */}
            <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
              <div
                className="bg-primary h-full rounded-full transition-all duration-500"
                style={{
                  width: `${Math.min(
                    100,
                    (metrics.stationLoads.BARISTA.waitingCount + metrics.stationLoads.BARISTA.preparingCount) * 15
                  )}%`,
                }}
              />
            </div>
          </div>

          {/* KITCHEN STATION */}
          <div className="p-5 bg-card text-card-foreground rounded-2xl border border-border shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-orange-500/15 text-orange-700 dark:text-orange-300 flex items-center justify-center">
                  <Utensils className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-foreground">Hot Kitchen</h4>
                  <p className="text-[11px] text-muted-foreground">Food & Breakfast</p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-800 dark:text-orange-200 text-xs font-bold">
                {metrics.stationLoads.KITCHEN.waitingCount + metrics.stationLoads.KITCHEN.preparingCount} items
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between text-muted-foreground">
                <span>Waiting in Queue:</span>
                <span className="font-bold text-foreground">{metrics.stationLoads.KITCHEN.waitingCount} items</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Currently Cooking:</span>
                <span className="font-bold text-orange-600 dark:text-orange-400">{metrics.stationLoads.KITCHEN.preparingCount} items</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Avg Cycle Time:</span>
                <span className="font-bold text-foreground">{metrics.stationLoads.KITCHEN.avgPrepMinutes} mins</span>
              </div>
            </div>

            {/* Load bar */}
            <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
              <div
                className="bg-orange-500 h-full rounded-full transition-all duration-500"
                style={{
                  width: `${Math.min(
                    100,
                    (metrics.stationLoads.KITCHEN.waitingCount + metrics.stationLoads.KITCHEN.preparingCount) * 20
                  )}%`,
                }}
              />
            </div>
          </div>

          {/* BAKERY STATION */}
          <div className="p-5 bg-card text-card-foreground rounded-2xl border border-border shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-700 dark:text-rose-300 flex items-center justify-center">
                  <Cake className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-foreground">Bakery & Pastry</h4>
                  <p className="text-[11px] text-muted-foreground">Pastries & Desserts</p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-800 dark:text-rose-200 text-xs font-bold">
                {metrics.stationLoads.BAKERY.waitingCount + metrics.stationLoads.BAKERY.preparingCount} items
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between text-muted-foreground">
                <span>Waiting in Queue:</span>
                <span className="font-bold text-foreground">{metrics.stationLoads.BAKERY.waitingCount} items</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Warming / Plating:</span>
                <span className="font-bold text-rose-600 dark:text-rose-400">{metrics.stationLoads.BAKERY.preparingCount} items</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Avg Cycle Time:</span>
                <span className="font-bold text-foreground">{metrics.stationLoads.BAKERY.avgPrepMinutes} mins</span>
              </div>
            </div>

            {/* Load bar */}
            <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
              <div
                className="bg-rose-500 h-full rounded-full transition-all duration-500"
                style={{
                  width: `${Math.min(
                    100,
                    (metrics.stationLoads.BAKERY.waitingCount + metrics.stationLoads.BAKERY.preparingCount) * 20
                  )}%`,
                }}
              />
            </div>
          </div>
        </div>
      </div>
      </>
      )}

      {/* Instant Shift-End Physical Reporting & Print Modal */}
      <ShiftPrintReportModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        metrics={metrics}
        activeStore={activeStore}
        dateRange={dateRange}
        topProducts={topProducts}
        revenueToday={revenueToday}
        totalOrdersToday={totalOrdersToday}
        avgTicket={avgTicket}
        secondaryRevenueDisplay={secondaryRevenueDisplay}
        filteredSalesTrends={filteredSalesTrends}
      />
    </div>
  );
};
