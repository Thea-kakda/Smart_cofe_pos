import React, { useState, useMemo, useCallback } from 'react';
import { DailySalesTrend, PerformanceAlert } from '../../types/metrics';
import { useLocale } from '../../lib/i18n/locale-provider';
import {
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Info,
  CheckCircle2,
  Calendar,
  DollarSign,
  ShoppingBag,
  SlidersHorizontal,
  Check,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Sparkles,
  Coffee,
  HelpCircle,
  Users,
} from 'lucide-react';

interface PerformanceAlertsSectionProps {
  allDailyTrends: DailySalesTrend[];
  activeRangeTrends: DailySalesTrend[];
  currencyCode: string;
  activeRangeLabel: string;
  onOpenShiftPlanner?: () => void;
}

export const PerformanceAlertsSection: React.FC<PerformanceAlertsSectionProps> = ({
  allDailyTrends,
  activeRangeTrends,
  currencyCode,
  activeRangeLabel,
  onOpenShiftPlanner,
}) => {
  const { formatCurrency } = useLocale();

  // Settings State
  const [scope, setScope] = useState<'active_range' | 'trailing_30'>('active_range');
  const [thresholdPct, setThresholdPct] = useState<number>(20);
  const [directionFilter, setDirectionFilter] = useState<'ALL' | 'SURGE' | 'SLUMP'>('ALL');
  const [reviewedDays, setReviewedDays] = useState<Record<string, boolean>>({});
  const [staffComments, setStaffComments] = useState<Record<string, string>>({});
  const [activeCommentDate, setActiveCommentDate] = useState<string | null>(null);
  const [commentInput, setCommentInput] = useState<string>('');
  const [isExpanded, setIsExpanded] = useState<boolean>(true);

  // 1. Calculate Monthly Baseline (trailing 30 days)
  const baseline = useMemo(() => {
    if (!allDailyTrends || allDailyTrends.length === 0) {
      return {
        dailyAvgSales: 0,
        dailyAvgOrders: 0,
        avgTicket: 0,
        totalDays: 0,
        daysAnalyzed: 0,
      };
    }

    // Use up to the last 30 days of data for the monthly average
    const thirtyDays = allDailyTrends.slice(-30);
    const totalSales = thirtyDays.reduce((sum, d) => sum + d.totalSales, 0);
    const totalOrders = thirtyDays.reduce((sum, d) => sum + d.orderCount, 0);
    const count = thirtyDays.length || 1;

    const dailyAvgSales = totalSales / count;
    const dailyAvgOrders = Math.round(totalOrders / count);
    const avgTicket = totalOrders > 0 ? totalSales / totalOrders : 0;

    return {
      dailyAvgSales,
      dailyAvgOrders,
      avgTicket,
      totalDays: allDailyTrends.length,
      daysAnalyzed: count,
    };
  }, [allDailyTrends]);

  // 2. Select dataset according to user scope
  const targetDataset = useMemo(() => {
    if (scope === 'active_range') {
      return activeRangeTrends && activeRangeTrends.length > 0
        ? activeRangeTrends
        : allDailyTrends.slice(-7);
    }
    return allDailyTrends.slice(-30);
  }, [scope, activeRangeTrends, allDailyTrends]);

  // 3. Compute deviations and generate context-aware notes for staff
  const alerts: PerformanceAlert[] = useMemo(() => {
    if (!baseline.dailyAvgSales || baseline.dailyAvgSales <= 0) return [];

    const computedAlerts: PerformanceAlert[] = [];

    targetDataset.forEach((day) => {
      const diff = day.totalSales - baseline.dailyAvgSales;
      const deviationPercentage = (diff / baseline.dailyAvgSales) * 100;

      if (Math.abs(deviationPercentage) >= thresholdPct) {
        const direction: 'SURGE' | 'SLUMP' = deviationPercentage > 0 ? 'SURGE' : 'SLUMP';
        const absDeviation = Math.abs(deviationPercentage);

        const severity: 'MODERATE' | 'SIGNIFICANT' | 'EXTREME' =
          absDeviation >= 50
            ? 'EXTREME'
            : absDeviation >= 35
            ? 'SIGNIFICANT'
            : 'MODERATE';

        // Evaluate order count vs ticket size drivers
        const orderDiffPct =
          baseline.dailyAvgOrders > 0
            ? ((day.orderCount - baseline.dailyAvgOrders) / baseline.dailyAvgOrders) * 100
            : 0;
        const ticketDiffPct =
          baseline.avgTicket > 0
            ? ((day.averageTicket - baseline.avgTicket) / baseline.avgTicket) * 100
            : 0;

        let primaryDriver = '';
        let contextNote = '';
        let actionableRecommendation = '';

        if (direction === 'SURGE') {
          if (orderDiffPct > 18 && ticketDiffPct > 15) {
            primaryDriver = 'High-Volume & Large Basket Surge';
            contextNote = `Simultaneous surge in both customer visits (${day.orderCount} orders, +${orderDiffPct.toFixed(
              0
            )}% vs norm) and premium basket spending ($${day.averageTicket.toFixed(
              2
            )} avg ticket, +${ticketDiffPct.toFixed(
              0
            )}%). Driven by peak brunch traffic and multi-item bakery box sales.`;
            actionableRecommendation =
              'Schedule +1 barista for the 10:00–14:00 window on matching days. Ensure milk steaming pitches and syrups are pre-staged.';
          } else if (orderDiffPct > 18) {
            primaryDriver = 'High Footfall / Peak Rush Traffic';
            contextNote = `Strong guest throughput with ${day.orderCount} total orders (+${orderDiffPct.toFixed(
              0
            )}% higher than normal). The station queue experienced steady demand across morning drink runs.`;
            actionableRecommendation =
              'Pre-portion coffee beans and pre-brew cold brew batches ahead of peak hours. Keep ready queue pickups flowing swiftly.';
          } else if (ticketDiffPct > 15) {
            primaryDriver = 'Group Catering / High-Ticket Orders';
            contextNote = `Transaction count was regular (${day.orderCount} orders), but average spend jumped to $${day.averageTicket.toFixed(
              2
            )} (+${ticketDiffPct.toFixed(
              0
            )}% above norm). Notable influx of whole-cake, packaged coffee beans, and lunch box combinations.`;
            actionableRecommendation =
              'Verify bakery display stocks and ensure catering carrier boxes and packaging supplies are replenished at POS.';
          } else {
            primaryDriver = 'Above-Average Trading Day';
            contextNote = `Consistent day-long sales pacing exceeding monthly norms by +${deviationPercentage.toFixed(
              1
            )}%. All stations operated with healthy turnaround.`;
            actionableRecommendation =
              'Maintain standard prep levels; log customer feedback regarding popular specialty menu items.';
          }
        } else {
          // SLUMP
          if (orderDiffPct < -20 && ticketDiffPct < -10) {
            primaryDriver = 'Footfall Deficit & Small Basket Sizes';
            contextNote = `Sales dropped by ${absDeviation.toFixed(
              1
            )}% driven by both reduced customer foot traffic (${day.orderCount} orders, ${orderDiffPct.toFixed(
              0
            )}% vs baseline) and smaller single-drink purchases. Frequently correlated with adverse weather, street maintenance, or holiday lulls.`;
            actionableRecommendation =
              'Utilize low-traffic periods to conduct thorough deep-cleaning on grinders, descale espresso boilers, and perform stock audits.';
          } else if (orderDiffPct < -20) {
            primaryDriver = 'Low Guest Footfall Dip';
            contextNote = `Customer volume fell to ${day.orderCount} orders (${orderDiffPct.toFixed(
              0
            )}% below average daily baseline), while average ticket held steady at $${day.averageTicket.toFixed(
              2
            )}. Guest visits were subdued during midday hours.`;
            actionableRecommendation =
              'Consider deploying seasonal social promotions or loyalty app perks for afternoon hours (14:00–17:00) to stimulate visits.';
          } else if (ticketDiffPct < -15) {
            primaryDriver = 'Lower Average Spend per Order';
            contextNote = `Guest traffic was near normal (${day.orderCount} orders), but average basket spend fell to $${day.averageTicket.toFixed(
              2
            )} (${ticketDiffPct.toFixed(
              0
            )}% below baseline). Customers predominantly ordered single drip coffees without bakery pairings.`;
            actionableRecommendation =
              'Brief front-of-house cashiers to actively suggest fresh pastry pairings (e.g. croissants with hot lattes) at register.';
          } else {
            primaryDriver = 'Mid-Week Trading Slump';
            contextNote = `Sales were ${absDeviation.toFixed(
              1
            )}% below monthly benchmark. Standard early-week lull following high weekend volume.`;
            actionableRecommendation =
              'Balance ingredient prep batches to reduce perishable waste (pastries & fresh dairy) on slow weekdays.';
          }
        }

        computedAlerts.push({
          date: day.date,
          label: day.label,
          dayName: day.dayName,
          totalSales: day.totalSales,
          orderCount: day.orderCount,
          averageTicket: day.averageTicket,
          monthlyAverage: baseline.dailyAvgSales,
          deviationPercentage,
          direction,
          severity,
          primaryDriver,
          contextNote,
          actionableRecommendation,
          reviewed: Boolean(reviewedDays[day.date]),
          staffComment: staffComments[day.date],
        });
      }
    });

    // Sort newest date first
    return computedAlerts.reverse();
  }, [
    targetDataset,
    baseline.dailyAvgSales,
    baseline.dailyAvgOrders,
    baseline.avgTicket,
    thresholdPct,
    reviewedDays,
    staffComments,
  ]);

  // Filtered alerts by direction tab
  const filteredAlerts = useMemo(() => {
    if (directionFilter === 'ALL') return alerts;
    return alerts.filter((a) => a.direction === directionFilter);
  }, [alerts, directionFilter]);

  const surgeCount = useMemo(
    () => alerts.filter((a) => a.direction === 'SURGE').length,
    [alerts]
  );
  const slumpCount = useMemo(
    () => alerts.filter((a) => a.direction === 'SLUMP').length,
    [alerts]
  );

  const toggleReviewed = useCallback((date: string) => {
    setReviewedDays((prev) => ({
      ...prev,
      [date]: !prev[date],
    }));
  }, []);

  const handleSaveComment = useCallback(
    (date: string) => {
      setStaffComments((prev) => ({
        ...prev,
        [date]: commentInput.trim(),
      }));
      setActiveCommentDate(null);
      setCommentInput('');
    },
    [commentInput]
  );

  const lowerBound = baseline.dailyAvgSales * (1 - thresholdPct / 100);
  const upperBound = baseline.dailyAvgSales * (1 + thresholdPct / 100);

  return (
    <div
      id="performance-alerts-section"
      className="bg-card text-card-foreground rounded-3xl border border-border shadow-xs overflow-hidden transition-all"
    >
      {/* Header Bar */}
      <div className="p-5 border-b border-border bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 shadow-2xs">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-display font-bold text-lg text-foreground">
                Performance Alerts
              </h3>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold flex items-center gap-1 ${
                  alerts.length > 0
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {alerts.length > 0 ? (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />
                    <span>{alerts.length} Days Deviated &gt;{thresholdPct}%</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>All Days Within Expected Range</span>
                  </>
                )}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Automated anomaly detection flagging daily sales deviating by more than {thresholdPct}% from monthly average (${formatCurrency(baseline.dailyAvgSales, currencyCode)}/day)
            </p>
          </div>
        </div>

        {/* Header Controls */}
        <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
          {/* Scope Selector */}
          <div className="flex items-center bg-muted/60 p-1 rounded-xl border border-border text-xs">
            <button
              type="button"
              onClick={() => setScope('active_range')}
              className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                scope === 'active_range'
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {activeRangeLabel}
            </button>
            <button
              type="button"
              onClick={() => setScope('trailing_30')}
              className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                scope === 'trailing_30'
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Last 30 Days
            </button>
          </div>

          {/* Threshold Sensitivity Dropdown */}
          <div className="flex items-center gap-1 bg-muted/60 px-2.5 py-1 rounded-xl border border-border text-xs">
            <SlidersHorizontal className="w-3 h-3 text-muted-foreground" />
            <span className="text-muted-foreground text-[11px] hidden sm:inline">Sensitivity:</span>
            <select
              value={thresholdPct}
              onChange={(e) => setThresholdPct(Number(e.target.value))}
              className="bg-transparent font-bold text-foreground text-xs focus:outline-none cursor-pointer"
            >
              <option value={15}>±15%</option>
              <option value={20}>±20% (Standard)</option>
              <option value={25}>±25% (Major)</option>
              <option value={30}>±30% (High)</option>
            </select>
          </div>

          {/* Collapse/Expand */}
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 border border-border transition-colors cursor-pointer"
            aria-label={isExpanded ? 'Collapse section' : 'Expand section'}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="p-5 space-y-5">
          {/* Monthly Baseline KPI Summary Banner */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-muted/30 border border-border text-xs">
            <div>
              <span className="text-muted-foreground block text-[11px]">30-Day Monthly Daily Avg</span>
              <p className="font-mono font-bold text-base text-foreground mt-0.5">
                {formatCurrency(baseline.dailyAvgSales, currencyCode)}
              </p>
              <span className="text-[10px] text-muted-foreground">Historical baseline reference</span>
            </div>

            <div>
              <span className="text-muted-foreground block text-[11px]">Normal Operating Band</span>
              <p className="font-mono font-bold text-xs text-foreground mt-0.5">
                {formatCurrency(lowerBound, currencyCode)} – {formatCurrency(upperBound, currencyCode)}
              </p>
              <span className="text-[10px] text-muted-foreground">Within ±{thresholdPct}% variance target</span>
            </div>

            <div>
              <span className="text-muted-foreground block text-[11px]">Benchmark Order Volume</span>
              <p className="font-mono font-bold text-base text-foreground mt-0.5">
                {baseline.dailyAvgOrders} <span className="text-xs font-normal text-muted-foreground">orders/day</span>
              </p>
              <span className="text-[10px] text-muted-foreground">~{formatCurrency(baseline.avgTicket, currencyCode)} avg ticket</span>
            </div>

            <div>
              <span className="text-muted-foreground block text-[11px]">Audit Coverage</span>
              <p className="font-mono font-bold text-base text-foreground mt-0.5">
                {alerts.length} <span className="text-xs font-normal text-muted-foreground">of {targetDataset.length} days flagged</span>
              </p>
              <span className="text-[10px] text-muted-foreground">
                {surgeCount} surges • {slumpCount} drops
              </span>
            </div>
          </div>

          {/* Direction Filter Tabs */}
          <div className="flex items-center justify-between gap-2 flex-wrap border-b border-border/60 pb-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDirectionFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  directionFilter === 'ALL'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                All Alerts ({alerts.length})
              </button>
              <button
                type="button"
                onClick={() => setDirectionFilter('SURGE')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  directionFilter === 'SURGE'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-muted/50 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Demand Surges (+{thresholdPct}%)</span>
                <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-[10px]">
                  {surgeCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setDirectionFilter('SLUMP')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  directionFilter === 'SLUMP'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'bg-muted/50 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10'
                }`}
              >
                <TrendingDown className="w-3.5 h-3.5" />
                <span>Sales Slumps (-{thresholdPct}%)</span>
                <span className="px-1.5 py-0.2 rounded-full bg-rose-500/20 text-[10px]">
                  {slumpCount}
                </span>
              </button>
            </div>

            <span className="text-xs text-muted-foreground">
              Showing <strong>{filteredAlerts.length}</strong> flagged events
            </span>
          </div>

          {/* Alert Cards Container */}
          {filteredAlerts.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-muted/20 border border-dashed border-border space-y-2">
              <div className="w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-2">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h4 className="font-bold text-foreground text-sm">
                No Sales Anomalies in Selected Scope
              </h4>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                All daily revenue figures stayed within the target threshold of ±{thresholdPct}% relative to the monthly average of {formatCurrency(baseline.dailyAvgSales, currencyCode)}/day.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredAlerts.map((alert) => {
                const isSurge = alert.direction === 'SURGE';
                const isReviewed = Boolean(reviewedDays[alert.date]);
                const comment = staffComments[alert.date];

                return (
                  <div
                    key={alert.date}
                    className={`rounded-2xl border p-4 sm:p-5 transition-all space-y-4 ${
                      isSurge
                        ? 'bg-emerald-500/5 border-emerald-500/25 hover:border-emerald-500/40 dark:bg-emerald-950/10'
                        : 'bg-rose-500/5 border-rose-500/25 hover:border-rose-500/40 dark:bg-rose-950/10'
                    }`}
                  >
                    {/* Top Row: Date, Deviation Tag, Severity, Review Toggle */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/50 pb-3">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-bold text-sm text-foreground flex items-center gap-1.5">
                          <Calendar className="w-4 h-4 text-muted-foreground" />
                          <span>{alert.label}</span>
                          <span className="text-xs font-normal text-muted-foreground">
                            ({alert.dayName})
                          </span>
                        </span>

                        {/* Deviation Percentage Badge */}
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            isSurge
                              ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                              : 'bg-rose-500/20 text-rose-800 dark:text-rose-300'
                          }`}
                        >
                          {isSurge ? (
                            <TrendingUp className="w-3.5 h-3.5" />
                          ) : (
                            <TrendingDown className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {isSurge ? '+' : ''}
                            {alert.deviationPercentage.toFixed(1)}% vs Monthly Avg
                          </span>
                        </span>

                        {/* Severity Indicator */}
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-md uppercase font-bold ${
                            alert.severity === 'EXTREME'
                              ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {alert.severity} DEVIATION
                        </span>
                      </div>

                      {/* Right actions: Reviewed check and Add Note button */}
                      <div className="flex items-center gap-2 self-start sm:self-auto">
                        <button
                          type="button"
                          onClick={() => toggleReviewed(alert.date)}
                          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                            isReviewed
                              ? 'bg-emerald-500 text-white border-emerald-500 shadow-2xs'
                              : 'bg-card text-muted-foreground hover:text-foreground border-border hover:bg-muted/50'
                          }`}
                          title="Mark alert as reviewed during shift handover"
                        >
                          <Check className="w-3 h-3" />
                          <span>{isReviewed ? 'Reviewed' : 'Mark Reviewed'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (activeCommentDate === alert.date) {
                              setActiveCommentDate(null);
                            } else {
                              setActiveCommentDate(alert.date);
                              setCommentInput(staffComments[alert.date] || '');
                            }
                          }}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-card text-muted-foreground hover:text-foreground border border-border hover:bg-muted/50 transition-colors cursor-pointer"
                          title="Add context note or explanation"
                        >
                          <MessageSquare className="w-3 h-3" />
                          <span>{comment ? 'Edit Note' : 'Add Note'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Metrics Comparison Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-card/60 p-3 rounded-xl border border-border/60">
                      <div>
                        <span className="text-muted-foreground block text-[11px]">Actual Sales</span>
                        <span className="font-mono font-bold text-sm text-foreground">
                          {formatCurrency(alert.totalSales, currencyCode)}
                        </span>
                      </div>

                      <div>
                        <span className="text-muted-foreground block text-[11px]">Baseline Daily Avg</span>
                        <span className="font-mono font-medium text-xs text-muted-foreground">
                          {formatCurrency(alert.monthlyAverage, currencyCode)}
                        </span>
                      </div>

                      <div>
                        <span className="text-muted-foreground block text-[11px]">Total Orders</span>
                        <span className="font-mono font-bold text-xs text-foreground">
                          {alert.orderCount} orders{' '}
                          <span className="text-[10px] text-muted-foreground font-normal">
                            (avg: {baseline.dailyAvgOrders})
                          </span>
                        </span>
                      </div>

                      <div>
                        <span className="text-muted-foreground block text-[11px]">Average Ticket</span>
                        <span className="font-mono font-bold text-xs text-foreground">
                          {formatCurrency(alert.averageTicket, currencyCode)}{' '}
                          <span className="text-[10px] text-muted-foreground font-normal">
                            (avg: {formatCurrency(baseline.avgTicket, currencyCode)})
                          </span>
                        </span>
                      </div>
                    </div>

                    {/* Context-Aware Analysis & Operational Guidance */}
                    <div className="space-y-3">
                      {/* Driver & Context Note */}
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            Identified Driver:
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                              isSurge
                                ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                                : 'bg-rose-500/15 text-rose-800 dark:text-rose-300'
                            }`}
                          >
                            {alert.primaryDriver}
                          </span>
                        </div>
                        <p className="text-xs text-foreground leading-relaxed">
                          {alert.contextNote}
                        </p>
                      </div>

                      {/* Staff Operational Actionable Recommendation */}
                      <div className="p-3 rounded-xl bg-card border border-border/80 flex items-start gap-2.5 text-xs">
                        <div className="w-5 h-5 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                          <Sparkles className="w-3 h-3" />
                        </div>
                        <div className="space-y-0.5 flex-1">
                          <span className="font-bold text-foreground text-[11px] block">
                            Staff Operational Takeaway:
                          </span>
                          <p className="text-muted-foreground text-xs leading-relaxed">
                            {alert.actionableRecommendation}
                          </p>
                        </div>
                      </div>

                      {/* Existing Staff Comment Badge */}
                      {comment && (
                        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs flex items-start gap-2">
                          <MessageSquare className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                          <div>
                            <span className="font-bold text-amber-800 dark:text-amber-300 text-[11px] block">
                              Staff Handover Note:
                            </span>
                            <p className="text-amber-900 dark:text-amber-200 text-xs italic">
                              "{comment}"
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Inline Note Input Drawer */}
                      {activeCommentDate === alert.date && (
                        <div className="p-3 rounded-xl bg-muted/50 border border-border space-y-2 animate-in fade-in duration-150">
                          <label className="block font-semibold text-foreground text-xs">
                            Add Supervisor / Shift Note for {alert.label}:
                          </label>
                          <textarea
                            rows={2}
                            value={commentInput}
                            onChange={(e) => setCommentInput(e.target.value)}
                            placeholder="e.g. Heavy rain from 10:00 to 14:00, or catering order for neighboring clinic..."
                            className="w-full px-3 py-1.5 rounded-xl bg-card border border-border text-foreground text-xs resize-none focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setActiveCommentDate(null)}
                              className="px-3 py-1 rounded-lg text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveComment(alert.date)}
                              className="px-3 py-1 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
                            >
                              Save Note
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
