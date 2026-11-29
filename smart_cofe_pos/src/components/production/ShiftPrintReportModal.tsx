import React, { useState, useMemo, useCallback } from 'react';
import { ProductionMetrics, TopSellingProduct, DailySalesTrend } from '../../types/metrics';
import { Store } from '../../types/store';
import { DateRange } from './DateRangePicker';
import { useLocale } from '../../lib/i18n/locale-provider';
import { useAuth } from '../../contexts/AuthContext';
import {
  Printer,
  FileText,
  Copy,
  Check,
  X,
  Coffee,
  SlidersHorizontal,
  Clock,
  User,
  DollarSign,
  TrendingUp,
  AlertTriangle,  Receipt,
  Store as StoreIcon,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export type PrinterProfile = 'thermal' | 'standard';
export type ShiftType = 'morning' | 'afternoon' | 'evening' | 'fullday' | 'custom';

interface ShiftPrintReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  metrics: ProductionMetrics;
  activeStore: Store;
  dateRange: DateRange;
  topProducts: TopSellingProduct[];
  revenueToday: number;
  totalOrdersToday: number;
  avgTicket: number;
  secondaryRevenueDisplay?: string | null;
  filteredSalesTrends?: DailySalesTrend[];
}

export const ShiftPrintReportModal: React.FC<ShiftPrintReportModalProps> = ({
  isOpen,
  onClose,
  metrics,
  activeStore,
  dateRange,
  topProducts,
  revenueToday,
  totalOrdersToday,
  avgTicket,
  secondaryRevenueDisplay,
  filteredSalesTrends = [],
}) => {
  const { resolveText, formatCurrency, formatDateTime } = useLocale();
  const { user } = useAuth();

  // Print Profile & Settings State
  const [printerProfile, setPrinterProfile] = useState<PrinterProfile>('thermal');
  const [shiftType, setShiftType] = useState<ShiftType>('fullday');
  const [customShiftName, setCustomShiftName] = useState('Full Operations Shift');
  const [terminalId, setTerminalId] = useState('POS-TERM-01');
  const [supervisorName, setSupervisorName] = useState(
    user?.name || 'Store Supervisor'
  );
  const [shiftNotes, setShiftNotes] = useState(
    'Station equipment calibrated. Stock replenishment logged at changeover.'
  );

  // Cash Drawer Reconciliation State
  const [openingFloat, setOpeningFloat] = useState<number>(100.0);
  const estimatedCashSales = useMemo(() => {
    // Estimate cash portion (~40% of total revenue)
    return parseFloat((revenueToday * 0.4).toFixed(2));
  }, [revenueToday]);
  const [actualCashCounted, setActualCashCounted] = useState<number>(
    () => parseFloat((100.0 + estimatedCashSales).toFixed(2))
  );
  const expectedCashTotal = openingFloat + estimatedCashSales;
  const cashVariance = parseFloat((actualCashCounted - expectedCashTotal).toFixed(2));

  // Visibility Toggles
  const [showConfigPanel, setShowConfigPanel] = useState(true);
  const [includeTopProducts, setIncludeTopProducts] = useState(true);
  const [includeStationLoads, setIncludeStationLoads] = useState(true);
  const [includeCashRecon, setIncludeCashRecon] = useState(true);
  const [includeSignatures, setIncludeSignatures] = useState(true);
  const [includeTrendsTable, setIncludeTrendsTable] = useState(true);

  // Copy feedback state
  const [copiedText, setCopiedText] = useState(false);

  const printTimestamp = useMemo(() => new Date(), []);
  const storeName = resolveText(activeStore.name);
  const storeAddress = resolveText(activeStore.address);
  const currencyCode = activeStore.currencyCode;

  const resolvedShiftName = useMemo(() => {
    switch (shiftType) {
      case 'morning':
        return 'Morning Shift (06:00 - 14:00)';
      case 'afternoon':
        return 'Afternoon Shift (14:00 - 22:00)';
      case 'evening':
        return 'Evening / Night Shift (18:00 - Close)';
      case 'fullday':
        return 'Full Day Operations';
      case 'custom':
        return customShiftName || 'Custom Shift';
    }
  }, [shiftType, customShiftName]);

  // Generate plain-text representation (authentic ASCII thermal output)
  const plainTextReport = useMemo(() => {
    const divider = '==========================================';
    const subDivider = '------------------------------------------';
    const lines: string[] = [];

    lines.push(divider);
    lines.push(`         ${storeName.toUpperCase()}`);
    lines.push(`     ${storeAddress}`);
    lines.push(`          Tel: ${activeStore.phone}`);
    lines.push(divider);
    lines.push('   *** SHIFT-END PRODUCTION REPORT ***    ');
    lines.push(`Report Date:    ${dateRange.label}`);
    lines.push(`Generated:      ${printTimestamp.toLocaleString()}`);
    lines.push(`Shift:          ${resolvedShiftName}`);
    lines.push(`Terminal:       ${terminalId}`);
    lines.push(`Supervisor:     ${supervisorName}`);
    lines.push(subDivider);
    lines.push('REVENUE & ORDER SUMMARY');
    lines.push(`Gross Sales:    ${formatCurrency(revenueToday, currencyCode)}`);
    if (secondaryRevenueDisplay) {
      lines.push(`Dual Currency:  ${secondaryRevenueDisplay}`);
    }
    lines.push(`Completed Ords: ${totalOrdersToday}`);
    lines.push(`Average Ticket: ${formatCurrency(avgTicket, currencyCode)}`);
    lines.push(`Rush Status:    ${metrics.rushHourStatus ? 'ACTIVE RUSH' : 'NORMAL'}`);
    lines.push(`Delayed Orders: ${metrics.delayedOrdersCount}`);

    if (includeStationLoads) {
      lines.push(subDivider);
      lines.push('STATION LOAD & QUEUES');
      lines.push('Station    Wait  Prep  AvgTime  Staff');
      const stations = ['BARISTA', 'KITCHEN', 'BAKERY'] as const;
      stations.forEach((st) => {
        const load = metrics.stationLoads[st];
        if (load) {
          const name = st.padEnd(10, ' ');
          const wait = String(load.waitingCount).padStart(4, ' ');
          const prep = String(load.preparingCount).padStart(5, ' ');
          const time = `${load.avgPrepMinutes}m`.padStart(8, ' ');
          const staff = String(load.staffAssignedCount).padStart(6, ' ');
          lines.push(`${name} ${wait} ${prep} ${time} ${staff}`);
        }
      });
    }

    if (includeTopProducts && topProducts.length > 0) {
      lines.push(subDivider);
      lines.push('TOP 5 SELLING PRODUCTS');
      topProducts.forEach((p, idx) => {
        const name = resolveText(p.name);
        lines.push(`${idx + 1}. ${name} (${p.station})`);
        lines.push(
          `   Qty: ${p.quantitySold} | Rev: ${formatCurrency(p.totalRevenue, currencyCode)} (${p.percentageOfTopSold.toFixed(1)}%)`
        );
      });
    }

    if (includeCashRecon) {
      lines.push(subDivider);
      lines.push('CASH DRAWER RECONCILIATION');
      lines.push(`Opening Float:  ${formatCurrency(openingFloat, currencyCode)}`);
      lines.push(`Est. Cash Sales:${formatCurrency(estimatedCashSales, currencyCode)}`);
      lines.push(`Expected Cash:  ${formatCurrency(expectedCashTotal, currencyCode)}`);
      lines.push(`Actual Counted: ${formatCurrency(actualCashCounted, currencyCode)}`);
      lines.push(
        `Variance:       ${formatCurrency(cashVariance, currencyCode)} ${
          cashVariance === 0 ? '(BALANCED)' : cashVariance > 0 ? '(OVER)' : '(SHORT)'
        }`
      );
    }

    if (shiftNotes) {
      lines.push(subDivider);
      lines.push(`Notes: ${shiftNotes}`);
    }

    if (includeSignatures) {
      lines.push(subDivider);
      lines.push('SHIFT HANDOVER SIGN-OFF');
      lines.push('');
      lines.push('Shift Lead:   __________________________');
      lines.push('');
      lines.push('Store Mgr:    __________________________');
    }

    lines.push(divider);
    lines.push('       *** END OF SHIFT REPORT ***        ');
    lines.push(divider);

    return lines.join('\n');
  }, [
    storeName,
    storeAddress,
    activeStore.phone,
    currencyCode,
    dateRange.label,
    printTimestamp,
    resolvedShiftName,
    terminalId,
    supervisorName,
    formatCurrency,
    revenueToday,
    secondaryRevenueDisplay,
    totalOrdersToday,
    avgTicket,
    metrics,
    includeStationLoads,
    includeTopProducts,
    topProducts,
    resolveText,
    includeCashRecon,
    openingFloat,
    estimatedCashSales,
    expectedCashTotal,
    actualCashCounted,
    cashVariance,
    shiftNotes,
    includeSignatures,
  ]);

  const handleCopyText = useCallback(() => {
    navigator.clipboard.writeText(plainTextReport);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  }, [plainTextReport]);

  const handlePrint = useCallback(() => {
    // Trigger native browser print
    window.print();
  }, []);

  if (!isOpen) return null;

  return (
    <div
      id="shift-print-modal-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-200 print:p-0 print:bg-white print:static"
    >
      <div
        id="shift-print-modal-container"
        className="w-full max-w-5xl bg-card text-card-foreground rounded-3xl shadow-2xl border border-border flex flex-col max-h-[94vh] overflow-hidden print:border-none print:shadow-none print:max-h-none print:rounded-none print:w-full print:max-w-none"
      >
        {/* Top Header Bar (Hidden when printing) */}
        <div className="p-4 sm:p-5 bg-muted/60 border-b border-border flex items-center justify-between shrink-0 gap-3 print:hidden">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-primary/15 text-primary flex items-center justify-center shadow-xs">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display font-bold text-lg text-foreground leading-tight">
                  Shift-End Physical Reporting
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                  Print Ready
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Optimized layouts for instant POS thermal receipts or full-page standard office audits
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Format Profile Switcher */}
            <div className="hidden sm:flex items-center bg-card p-1 rounded-xl border border-border shadow-2xs">
              <button
                type="button"
                onClick={() => setPrinterProfile('thermal')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  printerProfile === 'thermal'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>80mm Thermal POS</span>
              </button>
              <button
                type="button"
                onClick={() => setPrinterProfile('standard')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  printerProfile === 'standard'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Standard Office (A4)</span>
              </button>
            </div>

            {/* Quick Actions */}
            <button
              type="button"
              onClick={handleCopyText}
              className="hidden md:flex items-center gap-1.5 px-3 py-2 rounded-xl bg-card hover:bg-muted text-foreground text-xs font-semibold border border-border transition-colors cursor-pointer"
              title="Copy plain ASCII text formatted for WhatsApp, Telegram, or chat logs"
            >
              {copiedText ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-600 font-bold">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Text</span>
                </>
              )}
            </button>

            <button
              type="button"
              id="print-shift-report-trigger-btn"
              onClick={handlePrint}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 shadow-xs active:scale-95 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print Now</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Mobile Profile Switcher Tabs (Hidden when printing) */}
        <div className="sm:hidden px-4 py-2 bg-muted/40 border-b border-border flex items-center justify-between gap-2 print:hidden">
          <button
            type="button"
            onClick={() => setPrinterProfile('thermal')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold text-center ${
              printerProfile === 'thermal'
                ? 'bg-primary text-primary-foreground shadow-2xs'
                : 'text-muted-foreground bg-card'
            }`}
          >
            80mm Thermal
          </button>
          <button
            type="button"
            onClick={() => setPrinterProfile('standard')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold text-center ${
              printerProfile === 'standard'
                ? 'bg-primary text-primary-foreground shadow-2xs'
                : 'text-muted-foreground bg-card'
            }`}
          >
            Standard A4
          </button>
        </div>

        {/* Main Body (Split layout: Settings on left, Print-ready Preview on right) */}
        <div className="flex-1 overflow-y-auto flex flex-col lg:flex-row print:overflow-visible print:block print:p-0">
          {/* Settings & Configuration Sidebar (Hidden when printing) */}
          <div className="w-full lg:w-80 p-5 bg-muted/20 border-b lg:border-b-0 lg:border-r border-border shrink-0 space-y-4 print:hidden">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Report Parameters</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowConfigPanel(!showConfigPanel)}
                className="text-xs text-primary font-semibold lg:hidden"
              >
                {showConfigPanel ? 'Collapse' : 'Expand'}
              </button>
            </div>

            {showConfigPanel && (
              <div className="space-y-4 text-xs">
                {/* Shift Selector */}
                <div>
                  <label className="block font-semibold text-foreground mb-1">
                    Shift Designation
                  </label>
                  <select
                    value={shiftType}
                    onChange={(e) => setShiftType(e.target.value as ShiftType)}
                    className="w-full px-3 py-1.5 rounded-xl bg-card border border-border text-foreground font-medium text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                  >
                    <option value="fullday">Full Day Operations</option>
                    <option value="morning">Morning Shift (06:00 - 14:00)</option>
                    <option value="afternoon">Afternoon Shift (14:00 - 22:00)</option>
                    <option value="evening">Evening / Closing Shift</option>
                    <option value="custom">Custom Shift...</option>
                  </select>
                  {shiftType === 'custom' && (
                    <input
                      type="text"
                      value={customShiftName}
                      onChange={(e) => setCustomShiftName(e.target.value)}
                      placeholder="e.g. Special Event Shift"
                      className="mt-1.5 w-full px-3 py-1.5 rounded-xl bg-card border border-border text-foreground text-xs"
                    />
                  )}
                </div>

                {/* Terminal & Supervisor */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-foreground mb-1">
                      Register ID
                    </label>
                    <input
                      type="text"
                      value={terminalId}
                      onChange={(e) => setTerminalId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-card border border-border text-foreground text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-foreground mb-1">
                      Supervisor
                    </label>
                    <input
                      type="text"
                      value={supervisorName}
                      onChange={(e) => setSupervisorName(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-card border border-border text-foreground text-xs"
                    />
                  </div>
                </div>

                {/* Cash Drawer Reconciliation Drawer */}
                <div className="p-3 rounded-xl bg-card border border-border space-y-2">
                  <div className="flex items-center justify-between font-bold text-foreground">
                    <span className="flex items-center gap-1">
                      <DollarSign className="w-3.5 h-3.5 text-primary" />
                      <span>Drawer Balancing</span>
                    </span>
                    <span
                      className={`font-mono text-[11px] font-black ${
                        cashVariance === 0
                          ? 'text-emerald-600'
                          : cashVariance > 0
                          ? 'text-blue-600'
                          : 'text-rose-600'
                      }`}
                    >
                      {cashVariance === 0 ? 'BALANCED' : formatCurrency(cashVariance, currencyCode)}
                    </span>
                  </div>

                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Opening Float:</span>
                      <input
                        type="number"
                        step="1"
                        value={openingFloat}
                        onChange={(e) => setOpeningFloat(parseFloat(e.target.value) || 0)}
                        className="w-20 px-1.5 py-0.5 text-right font-mono bg-muted/50 rounded border border-border"
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Est. Cash Sales:</span>
                      <span className="font-mono font-semibold">
                        {formatCurrency(estimatedCashSales, currencyCode)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Counted Cash:</span>
                      <input
                        type="number"
                        step="1"
                        value={actualCashCounted}
                        onChange={(e) => setActualCashCounted(parseFloat(e.target.value) || 0)}
                        className="w-20 px-1.5 py-0.5 text-right font-mono bg-muted/50 rounded border border-border"
                      />
                    </div>
                  </div>
                </div>

                {/* Shift Handover Notes */}
                <div>
                  <label className="block font-semibold text-foreground mb-1">
                    Shift Handover Remarks
                  </label>
                  <textarea
                    rows={2}
                    value={shiftNotes}
                    onChange={(e) => setShiftNotes(e.target.value)}
                    placeholder="Log stock alerts, machine cleanings, or handover comments..."
                    className="w-full px-3 py-1.5 rounded-xl bg-card border border-border text-foreground text-xs resize-none"
                  />
                </div>

                {/* Section Inclusion Toggles */}
                <div className="space-y-2 pt-2 border-t border-border/80">
                  <span className="font-semibold text-muted-foreground block text-[11px] uppercase tracking-wider">
                    Sections to Print
                  </span>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeTopProducts}
                      onChange={(e) => setIncludeTopProducts(e.target.checked)}
                      className="rounded text-primary focus:ring-primary"
                    />
                    <span>Top 5 Selling Products</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeStationLoads}
                      onChange={(e) => setIncludeStationLoads(e.target.checked)}
                      className="rounded text-primary focus:ring-primary"
                    />
                    <span>Station Capacity & Queues</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeCashRecon}
                      onChange={(e) => setIncludeCashRecon(e.target.checked)}
                      className="rounded text-primary focus:ring-primary"
                    />
                    <span>Cash Drawer Reconciliation</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeSignatures}
                      onChange={(e) => setIncludeSignatures(e.target.checked)}
                      className="rounded text-primary focus:ring-primary"
                    />
                    <span>Supervisor & Lead Sign-Off</span>
                  </label>
                  {printerProfile === 'standard' && (
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeTrendsTable}
                        onChange={(e) => setIncludeTrendsTable(e.target.checked)}
                        className="rounded text-primary focus:ring-primary"
                      />
                      <span>Sales History Trends Table</span>
                    </label>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Preview Canvas (This is the ONLY area visible during printing) */}
          <div className="flex-1 p-4 sm:p-6 bg-muted/40 overflow-y-auto flex justify-center items-start print:p-0 print:bg-white print:overflow-visible">
            {printerProfile === 'thermal' ? (
              /* ================= 80mm POS Thermal Receipt Canvas ================= */
              <div
                id="shift-report-printable"
                className="shift-report-printable-content shift-report-thermal-mode w-full max-w-[340px] bg-white p-5 rounded-2xl shadow-sm border border-stone-200 font-mono text-[11px] text-stone-900 space-y-3.5 leading-tight select-text print:border-none print:shadow-none print:p-0 print:w-full print:max-w-none"
              >
                {/* Thermal Header */}
                <div className="text-center space-y-1 pb-3 border-b-2 border-dashed border-stone-800">
                  <div className="w-7 h-7 rounded-full bg-stone-900 text-white flex items-center justify-center mx-auto mb-1">
                    <Coffee className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="font-black text-sm text-stone-900 uppercase font-sans tracking-widest">
                    {storeName}
                  </h3>
                  <p className="text-[10px] text-stone-700">{storeAddress}</p>
                  <p className="text-[10px] text-stone-700">Tel: {activeStore.phone}</p>
                  <div className="pt-2">
                    <div className="inline-block px-2 py-0.5 bg-stone-900 text-white text-[10px] font-bold uppercase tracking-wider">
                      SHIFT-END OPERATIONS REPORT
                    </div>
                  </div>
                </div>

                {/* Metadata */}
                <div className="space-y-0.5 text-[10px] pb-2 border-b border-dashed border-stone-400">
                  <div className="flex justify-between">
                    <span className="text-stone-600">Reporting Window:</span>
                    <span className="font-bold text-stone-900">{dateRange.label}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-600">Printed At:</span>
                    <span className="font-bold text-stone-900">
                      {formatDateTime(printTimestamp.toISOString())}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-600">Shift Name:</span>
                    <span className="font-bold text-stone-900">{resolvedShiftName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-600">POS Register:</span>
                    <span className="font-bold text-stone-900">{terminalId}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-600">Supervisor:</span>
                    <span className="font-bold text-stone-900">{supervisorName}</span>
                  </div>
                </div>

                {/* Core KPI Summary */}
                <div className="space-y-1 pb-2 border-b border-dashed border-stone-400">
                  <p className="font-bold text-[11px] text-stone-900 uppercase tracking-wider pb-0.5">
                    === REVENUE & ORDERS ===
                  </p>
                  <div className="flex justify-between text-xs">
                    <span className="font-bold">GROSS SALES:</span>
                    <span className="font-black text-sm">
                      {formatCurrency(revenueToday, currencyCode)}
                    </span>
                  </div>
                  {secondaryRevenueDisplay && (
                    <div className="flex justify-between text-[10px] text-stone-700">
                      <span>DUAL EQUIVALENT:</span>
                      <span className="font-semibold">{secondaryRevenueDisplay}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[11px]">
                    <span>Orders Completed:</span>
                    <span className="font-bold">{totalOrdersToday}</span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span>Average Ticket:</span>
                    <span className="font-bold">
                      {formatCurrency(avgTicket, currencyCode)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span>Rush Hour Status:</span>
                    <span className="font-bold">
                      {metrics.rushHourStatus ? 'ACTIVE RUSH' : 'NORMAL'}
                    </span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span>Delayed Orders (&gt;10m):</span>
                    <span className="font-bold">{metrics.delayedOrdersCount}</span>
                  </div>
                </div>

                {/* Station Capacity & Queues */}
                {includeStationLoads && (
                  <div className="space-y-1 pb-2 border-b border-dashed border-stone-400">
                    <p className="font-bold text-[11px] text-stone-900 uppercase tracking-wider pb-0.5">
                      === STATION QUEUES & WORKLOAD ===
                    </p>
                    <div className="text-[10px] font-bold text-stone-700 flex justify-between border-b border-stone-200 pb-0.5">
                      <span>STATION</span>
                      <span>WAIT / PREP / AVG / STAFF</span>
                    </div>
                    {(['BARISTA', 'KITCHEN', 'BAKERY'] as const).map((st) => {
                      const load = metrics.stationLoads[st];
                      if (!load) return null;
                      return (
                        <div key={st} className="flex justify-between text-[10px]">
                          <span className="font-bold">{st}:</span>
                          <span>
                            {load.waitingCount} wait | {load.preparingCount} prep |{' '}
                            {load.avgPrepMinutes}m | {load.staffAssignedCount} staff
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Top 5 Products */}
                {includeTopProducts && topProducts.length > 0 && (
                  <div className="space-y-1 pb-2 border-b border-dashed border-stone-400">
                    <p className="font-bold text-[11px] text-stone-900 uppercase tracking-wider pb-0.5">
                      === TOP 5 SELLING PRODUCTS ===
                    </p>
                    <div className="space-y-1">
                      {topProducts.map((p, idx) => (
                        <div key={p.productId} className="text-[10px] space-y-0.5">
                          <div className="flex justify-between font-bold">
                            <span>
                              #{idx + 1} {resolveText(p.name)}
                            </span>
                            <span>{p.quantitySold} units</span>
                          </div>
                          <div className="flex justify-between text-[9px] text-stone-600 pl-3">
                            <span>
                              {p.station} • @{formatCurrency(p.basePrice, currencyCode)}
                            </span>
                            <span>
                              {formatCurrency(p.totalRevenue, currencyCode)} (
                              {p.percentageOfTopSold.toFixed(1)}%)
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Cash Drawer Reconciliation */}
                {includeCashRecon && (
                  <div className="space-y-1 pb-2 border-b border-dashed border-stone-400">
                    <p className="font-bold text-[11px] text-stone-900 uppercase tracking-wider pb-0.5">
                      === CASH RECONCILIATION ===
                    </p>
                    <div className="flex justify-between text-[10px]">
                      <span>Opening Float:</span>
                      <span>{formatCurrency(openingFloat, currencyCode)}</span>
                    </div>
                    <div className="flex justify-between text-[10px]">
                      <span>Est. Cash Sales:</span>
                      <span>{formatCurrency(estimatedCashSales, currencyCode)}</span>
                    </div>
                    <div className="flex justify-between text-[10px] font-semibold">
                      <span>Expected In Drawer:</span>
                      <span>{formatCurrency(expectedCashTotal, currencyCode)}</span>
                    </div>
                    <div className="flex justify-between text-[10px] font-bold">
                      <span>Actual Counted:</span>
                      <span>{formatCurrency(actualCashCounted, currencyCode)}</span>
                    </div>
                    <div className="flex justify-between text-[11px] font-black pt-0.5 border-t border-stone-200">
                      <span>DRAWER VARIANCE:</span>
                      <span
                        className={
                          cashVariance === 0
                            ? 'text-stone-900'
                            : cashVariance > 0
                            ? 'text-stone-900'
                            : 'text-stone-900 underline'
                        }
                      >
                        {formatCurrency(cashVariance, currencyCode)}{' '}
                        {cashVariance === 0 ? '(BALANCED)' : cashVariance > 0 ? '(OVER)' : '(SHORT)'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Shift Handover Notes */}
                {shiftNotes && (
                  <div className="space-y-0.5 pb-2 border-b border-dashed border-stone-400 text-[10px]">
                    <p className="font-bold uppercase">=== SHIFT NOTES ===</p>
                    <p className="italic text-stone-700 leading-snug">{shiftNotes}</p>
                  </div>
                )}

                {/* Signatures */}
                {includeSignatures && (
                  <div className="space-y-3 pt-1 text-[10px]">
                    <div className="space-y-1">
                      <p className="text-stone-600">Shift Lead / Cashier:</p>
                      <div className="border-b border-stone-800 h-6" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-stone-600">Duty Manager / Sign-off:</p>
                      <div className="border-b border-stone-800 h-6" />
                    </div>
                  </div>
                )}

                {/* Thermal Footer */}
                <div className="text-center pt-2 text-[9px] text-stone-500 space-y-0.5 border-t-2 border-dashed border-stone-800">
                  <p className="font-bold text-stone-800 uppercase">
                    *** END OF SHIFT REPORT ***
                  </p>
                  <p>SMART POS & Production Display System</p>
                  <p className="font-mono">ID: {metrics.storeId.toUpperCase()}-{Date.now().toString().slice(-6)}</p>
                </div>
              </div>
            ) : (
              /* ================= Standard Office A4/Letter Canvas ================= */
              <div
                id="shift-report-printable"
                className="shift-report-printable-content shift-report-standard-mode w-full max-w-[800px] bg-white p-8 sm:p-10 rounded-2xl shadow-sm border border-stone-200 text-stone-900 space-y-6 select-text print:border-none print:shadow-none print:p-0 print:w-full print:max-w-none"
              >
                {/* Executive A4 Header */}
                <div className="flex items-start justify-between border-b-2 border-stone-900 pb-5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-stone-900 text-white flex items-center justify-center">
                        <Coffee className="w-4 h-4" />
                      </div>
                      <h1 className="font-black text-xl text-stone-900 uppercase font-sans tracking-tight">
                        {storeName}
                      </h1>
                    </div>
                    <p className="text-xs text-stone-600">{storeAddress} • Tel: {activeStore.phone}</p>
                    <p className="text-xs text-stone-500 font-mono">Store Code: {activeStore.code}</p>
                  </div>

                  <div className="text-right space-y-1">
                    <div className="inline-block px-3 py-1 bg-stone-900 text-white text-xs font-bold uppercase tracking-wider rounded-sm">
                      Shift-End Physical Audit
                    </div>
                    <p className="text-xs text-stone-600">
                      Report Window: <strong className="text-stone-900">{dateRange.label}</strong>
                    </p>
                    <p className="text-xs text-stone-500 font-mono">
                      Generated: {printTimestamp.toLocaleString()}
                    </p>
                  </div>
                </div>

                {/* Shift Details Meta Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-stone-50 p-3 rounded-lg border border-stone-200 text-xs">
                  <div>
                    <span className="text-stone-500 block text-[10px] uppercase font-bold">Shift Name</span>
                    <span className="font-bold text-stone-900">{resolvedShiftName}</span>
                  </div>
                  <div>
                    <span className="text-stone-500 block text-[10px] uppercase font-bold">Terminal / Register</span>
                    <span className="font-mono font-bold text-stone-900">{terminalId}</span>
                  </div>
                  <div>
                    <span className="text-stone-500 block text-[10px] uppercase font-bold">Supervisor On Duty</span>
                    <span className="font-bold text-stone-900">{supervisorName}</span>
                  </div>
                  <div>
                    <span className="text-stone-500 block text-[10px] uppercase font-bold">Production Health</span>
                    <span className="font-bold text-stone-900">
                      {metrics.delayedOrdersCount === 0 ? 'Optimal (0 Delayed)' : `${metrics.delayedOrdersCount} Delayed`}
                    </span>
                  </div>
                </div>

                {/* Key Executive KPI Cards Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 print-break-inside-avoid">
                  <div className="p-4 rounded-xl border border-stone-300 bg-stone-50/50 space-y-1">
                    <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                      Total Gross Sales
                    </span>
                    <p className="font-black text-2xl text-stone-900 font-mono">
                      {formatCurrency(revenueToday, currencyCode)}
                    </p>
                    {secondaryRevenueDisplay && (
                      <p className="text-[11px] text-stone-600 font-medium">
                        ≈ {secondaryRevenueDisplay}
                      </p>
                    )}
                  </div>

                  <div className="p-4 rounded-xl border border-stone-300 bg-stone-50/50 space-y-1">
                    <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                      Completed Orders
                    </span>
                    <p className="font-black text-2xl text-stone-900 font-mono">
                      {totalOrdersToday}
                    </p>
                    <p className="text-[11px] text-stone-500">Tickets processed</p>
                  </div>

                  <div className="p-4 rounded-xl border border-stone-300 bg-stone-50/50 space-y-1">
                    <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                      Average Ticket
                    </span>
                    <p className="font-black text-2xl text-stone-900 font-mono">
                      {formatCurrency(avgTicket, currencyCode)}
                    </p>
                    <p className="text-[11px] text-stone-500">Per paying transaction</p>
                  </div>

                  <div className="p-4 rounded-xl border border-stone-300 bg-stone-50/50 space-y-1">
                    <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                      Avg Prep Speed
                    </span>
                    <p className="font-black text-2xl text-stone-900 font-mono">
                      {metrics.stationLoads.BARISTA.avgPrepMinutes}m
                    </p>
                    <p className="text-[11px] text-stone-500">Barista throughput</p>
                  </div>
                </div>

                {/* Station Capacity & Queues Table */}
                {includeStationLoads && (
                  <div className="space-y-2 print-break-inside-avoid">
                    <h3 className="font-bold text-xs uppercase tracking-wider text-stone-700">
                      Station Capacity & Queue Workload
                    </h3>
                    <table className="w-full text-left border-collapse text-xs border border-stone-300">
                      <thead>
                        <tr className="bg-stone-100 border-b border-stone-300 text-stone-700 font-bold">
                          <th className="py-2 px-3">Station</th>
                          <th className="py-2 px-3 text-center">Orders Waiting</th>
                          <th className="py-2 px-3 text-center">Orders Preparing</th>
                          <th className="py-2 px-3 text-center">Average Prep Time</th>
                          <th className="py-2 px-3 text-center">Staff Deployed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-200">
                        {(['BARISTA', 'KITCHEN', 'BAKERY'] as const).map((st) => {
                          const load = metrics.stationLoads[st];
                          return (
                            <tr key={st}>
                              <td className="py-2 px-3 font-bold text-stone-900">{st}</td>
                              <td className="py-2 px-3 text-center font-mono">{load.waitingCount}</td>
                              <td className="py-2 px-3 text-center font-mono">{load.preparingCount}</td>
                              <td className="py-2 px-3 text-center font-mono">{load.avgPrepMinutes} mins</td>
                              <td className="py-2 px-3 text-center font-mono">{load.staffAssignedCount} active</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Top 5 Products Table */}
                {includeTopProducts && topProducts.length > 0 && (
                  <div className="space-y-2 print-break-inside-avoid">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-xs uppercase tracking-wider text-stone-700">
                        Top 5 Selling Menu Products
                      </h3>
                      <span className="text-[11px] text-stone-500 font-mono">
                        Ranked by Units Sold
                      </span>
                    </div>
                    <table className="w-full text-left border-collapse text-xs border border-stone-300">
                      <thead>
                        <tr className="bg-stone-100 border-b border-stone-300 text-stone-700 font-bold">
                          <th className="py-2 px-2.5 w-10 text-center">#</th>
                          <th className="py-2 px-3">Product Name</th>
                          <th className="py-2 px-3">Station</th>
                          <th className="py-2 px-3 text-right">Unit Price</th>
                          <th className="py-2 px-3 text-center">Units Sold</th>
                          <th className="py-2 px-3 text-right">Total Revenue</th>
                          <th className="py-2 px-3 text-right">Volume Share</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-200">
                        {topProducts.map((p, idx) => (
                          <tr key={p.productId}>
                            <td className="py-2 px-2.5 text-center font-bold">{idx + 1}</td>
                            <td className="py-2 px-3 font-semibold text-stone-900">
                              {resolveText(p.name)}
                              <span className="text-[10px] text-stone-500 font-mono ml-2">[{p.sku}]</span>
                            </td>
                            <td className="py-2 px-3 text-stone-700">{p.station}</td>
                            <td className="py-2 px-3 text-right font-mono text-stone-600">
                              {formatCurrency(p.basePrice, currencyCode)}
                            </td>
                            <td className="py-2 px-3 text-center font-bold font-mono text-stone-900">
                              {p.quantitySold}
                            </td>
                            <td className="py-2 px-3 text-right font-bold font-mono text-stone-900">
                              {formatCurrency(p.totalRevenue, currencyCode)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-stone-700">
                              {p.percentageOfTopSold.toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Cash Reconciliation & Financial Audit Strip */}
                {includeCashRecon && (
                  <div className="p-4 rounded-xl border border-stone-300 bg-stone-50/70 space-y-2 print-break-inside-avoid">
                    <h3 className="font-bold text-xs uppercase tracking-wider text-stone-700">
                      Cash Drawer Balancing & Reconciliation
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                      <div>
                        <span className="text-stone-500 block text-[10px]">Opening Float</span>
                        <span className="font-mono font-bold">{formatCurrency(openingFloat, currencyCode)}</span>
                      </div>
                      <div>
                        <span className="text-stone-500 block text-[10px]">Est. Cash Sales</span>
                        <span className="font-mono font-bold">{formatCurrency(estimatedCashSales, currencyCode)}</span>
                      </div>
                      <div>
                        <span className="text-stone-500 block text-[10px]">Expected Cash</span>
                        <span className="font-mono font-bold">{formatCurrency(expectedCashTotal, currencyCode)}</span>
                      </div>
                      <div>
                        <span className="text-stone-500 block text-[10px]">Actual Counted</span>
                        <span className="font-mono font-bold">{formatCurrency(actualCashCounted, currencyCode)}</span>
                      </div>
                      <div>
                        <span className="text-stone-500 block text-[10px]">Audit Variance</span>
                        <span
                          className={`font-mono font-black ${
                            cashVariance === 0 ? 'text-emerald-700' : 'text-stone-900'
                          }`}
                        >
                          {formatCurrency(cashVariance, currencyCode)}{' '}
                          {cashVariance === 0 ? '(BALANCED)' : cashVariance > 0 ? '(OVER)' : '(SHORT)'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Shift Handover Remarks */}
                {shiftNotes && (
                  <div className="p-3.5 rounded-lg border border-stone-200 bg-white text-xs space-y-1 print-break-inside-avoid">
                    <span className="font-bold text-stone-700 text-[10px] uppercase">
                      Shift Supervisor Handover Remarks
                    </span>
                    <p className="text-stone-800 italic leading-relaxed">{shiftNotes}</p>
                  </div>
                )}

                {/* Sign-off Blocks */}
                {includeSignatures && (
                  <div className="grid grid-cols-2 gap-8 pt-6 border-t border-stone-300 print-break-inside-avoid text-xs">
                    <div className="space-y-4">
                      <div>
                        <p className="font-bold text-stone-900">Shift Lead / Cashier Sign-off</p>
                        <p className="text-[10px] text-stone-500">I certify all orders and cash drops are accounted for</p>
                      </div>
                      <div className="border-b border-stone-400 h-10" />
                      <div className="flex justify-between text-[10px] text-stone-500">
                        <span>Printed: {supervisorName}</span>
                        <span>Date: {printTimestamp.toLocaleDateString()}</span>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <p className="font-bold text-stone-900">Store Manager / Auditor Approval</p>
                        <p className="text-[10px] text-stone-500">Physical receipt verified against terminal telemetry</p>
                      </div>
                      <div className="border-b border-stone-400 h-10" />
                      <div className="flex justify-between text-[10px] text-stone-500">
                        <span>Signature</span>
                        <span>Date: ____/____/2026</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Standard Footer */}
                <div className="text-center pt-4 border-t border-stone-200 text-[10px] text-stone-400 font-mono">
                  SMART POS Production & Operations Display • Official Shift-End Record • Store ID: {activeStore.id}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
