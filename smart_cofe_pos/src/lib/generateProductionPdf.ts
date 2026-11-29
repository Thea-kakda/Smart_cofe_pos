import { jsPDF } from 'jspdf';
import { ProductionMetrics, DailySalesTrend } from '../types/metrics';
import { Store } from '../types/store';

interface GeneratePdfOptions {
  metrics: ProductionMetrics;
  activeStore: Store;
  dateRange: {
    startDate: string;
    endDate: string;
    label: string;
  };
  filteredSalesTrends: DailySalesTrend[];
  trendsPct: {
    revenueTrendPct: number;
    ordersTrendPct: number;
    avgPrepTimeTrendPct: number;
    waitingQueueTrendPct: number;
    preparingTrendPct: number;
    readyPickupTrendPct: number;
    completedOrdersTrendPct: number;
  };
  revenueToday: number;
  totalOrdersToday: number;
  avgTicket: number;
  secondaryRevenueDisplay?: string | null;
}

export function generateProductionPdf({
  metrics,
  activeStore,
  dateRange,
  filteredSalesTrends,
  trendsPct,
  revenueToday,
  totalOrdersToday,
  avgTicket,
  secondaryRevenueDisplay,
}: GeneratePdfOptions) {
  // A4 dimensions in mm: 210 x 297
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Colors
  const primaryNavy = [15, 23, 42] as const; // #0f172a
  const accentIndigo = [79, 70, 229] as const; // #4f46e5
  const emeraldGreen = [16, 185, 129] as const; // #10b981
  const amberOrange = [245, 158, 11] as const; // #f59e0b
  const slateGray = [100, 116, 139] as const; // #64748b
  const lightGrayBg = [248, 250, 252] as const; // #f8fafc
  const cardBorder = [226, 232, 240] as const; // #e2e8f0

  let y = margin;

  // 1. Header Banner
  doc.setFillColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
  doc.roundedRect(margin, y, contentWidth, 24, 3, 3, 'F');

  // Header Title
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('COFFEE POS • PRODUCTION & OPERATIONS REPORT', margin + 6, y + 9);

  // Header Subtitle & Store Info
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  const storeText = `Store: ${activeStore.name} (${activeStore.code})  |  Currency: ${activeStore.currencyCode}  |  Generated: ${new Date().toLocaleString()}`;
  doc.text(storeText, margin + 6, y + 17);

  // Period Badge on right of banner
  doc.setFillColor(accentIndigo[0], accentIndigo[1], accentIndigo[2]);
  doc.roundedRect(pageWidth - margin - 52, y + 5, 46, 14, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('FILTERED PERIOD', pageWidth - margin - 49, y + 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(dateRange.label, pageWidth - margin - 49, y + 15);

  y += 30;

  // 2. Section: Today's Executive KPIs
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
  doc.text("Today's Executive Production & Revenue KPIs", margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(slateGray[0], slateGray[1], slateGray[2]);
  doc.text('Real-time operational throughput and performance indicators', margin + 95, y);

  y += 4;

  // KPI Cards in 4 columns
  const colWidth = (contentWidth - 9) / 4;
  const kpiCardHeight = 22;

  const kpis = [
    {
      title: 'TOTAL REVENUE',
      value: `${activeStore.currencyCode} ${revenueToday.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      sub: secondaryRevenueDisplay ? `(${secondaryRevenueDisplay})` : '',
      trend: `${trendsPct.revenueTrendPct >= 0 ? '+' : ''}${trendsPct.revenueTrendPct.toFixed(1)}% vs yest`,
      isGood: trendsPct.revenueTrendPct >= 0,
    },
    {
      title: 'TOTAL ORDERS',
      value: `${totalOrdersToday} orders`,
      sub: `${metrics.completedTodayCount} done • ${metrics.cancelledTodayCount} canc`,
      trend: `${trendsPct.ordersTrendPct >= 0 ? '+' : ''}${trendsPct.ordersTrendPct.toFixed(1)}% vs yest`,
      isGood: trendsPct.ordersTrendPct >= 0,
    },
    {
      title: 'AVG PREP TIME',
      value: `${metrics.avgPrepTimeMinutes} min`,
      sub: 'Per completed order',
      trend: `${trendsPct.avgPrepTimeTrendPct >= 0 ? '+' : ''}${trendsPct.avgPrepTimeTrendPct.toFixed(1)}% vs yest`,
      isGood: trendsPct.avgPrepTimeTrendPct <= 0, // Lower is better
    },
    {
      title: 'AVERAGE TICKET',
      value: `${activeStore.currencyCode} ${avgTicket.toFixed(2)}`,
      sub: 'Spend per guest order',
      trend: 'Basket efficiency',
      isGood: true,
    },
  ];

  kpis.forEach((kpi, index) => {
    const cardX = margin + index * (colWidth + 3);
    
    // Background & border
    doc.setFillColor(lightGrayBg[0], lightGrayBg[1], lightGrayBg[2]);
    doc.setDrawColor(cardBorder[0], cardBorder[1], cardBorder[2]);
    doc.setLineWidth(0.3);
    doc.roundedRect(cardX, y, colWidth, kpiCardHeight, 2, 2, 'FD');

    // Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(slateGray[0], slateGray[1], slateGray[2]);
    doc.text(kpi.title, cardX + 3, y + 4.5);

    // Value
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
    doc.text(kpi.value, cardX + 3, y + 10.5);

    // Subtitle
    if (kpi.sub) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(slateGray[0], slateGray[1], slateGray[2]);
      doc.text(kpi.sub, cardX + 3, y + 14.5);
    }

    // Trend badge
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    if (kpi.isGood) {
      doc.setTextColor(emeraldGreen[0], emeraldGreen[1], emeraldGreen[2]);
    } else {
      doc.setTextColor(amberOrange[0], amberOrange[1], amberOrange[2]);
    }
    doc.text(kpi.trend, cardX + 3, y + 19);
  });

  y += kpiCardHeight + 5;

  // Secondary Row: Queue & Station Status
  const queueCards = [
    {
      title: 'WAITING IN QUEUE',
      value: `${metrics.waitingOrdersCount} orders`,
      detail: `Oldest: ~${metrics.oldestWaitingMinutes} min`,
      trend: `${trendsPct.waitingQueueTrendPct >= 0 ? '+' : ''}${trendsPct.waitingQueueTrendPct.toFixed(1)}%`,
    },
    {
      title: 'IN PREPARATION',
      value: `${metrics.preparingOrdersCount} orders`,
      detail: `Across 3 stations`,
      trend: `${trendsPct.preparingTrendPct >= 0 ? '+' : ''}${trendsPct.preparingTrendPct.toFixed(1)}%`,
    },
    {
      title: 'READY FOR PICKUP',
      value: `${metrics.readyOrdersCount} orders`,
      detail: 'Awaiting customer handover',
      trend: `${trendsPct.readyPickupTrendPct >= 0 ? '+' : ''}${trendsPct.readyPickupTrendPct.toFixed(1)}%`,
    },
    {
      title: 'DELAYED / ALERT',
      value: `${metrics.delayedOrdersCount} delayed`,
      detail: metrics.delayedOrdersCount > 0 ? 'Exceeds SLA standard' : 'Optimal pace maintained',
      trend: metrics.delayedOrdersCount > 0 ? 'Needs Attention' : 'All clear',
    },
  ];

  queueCards.forEach((q, idx) => {
    const cardX = margin + idx * (colWidth + 3);
    doc.setFillColor(lightGrayBg[0], lightGrayBg[1], lightGrayBg[2]);
    doc.setDrawColor(cardBorder[0], cardBorder[1], cardBorder[2]);
    doc.setLineWidth(0.3);
    doc.roundedRect(cardX, y, colWidth, 16, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(slateGray[0], slateGray[1], slateGray[2]);
    doc.text(q.title, cardX + 3, y + 4.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
    doc.text(q.value, cardX + 3, y + 9.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(slateGray[0], slateGray[1], slateGray[2]);
    doc.text(q.detail, cardX + 3, y + 13.5);
  });

  y += 21;

  // 3. Section: Production Stations Capacity & Load
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
  doc.text('Station Capacity & Real-Time Workload', margin, y);
  y += 4;

  const stationColWidth = (contentWidth - 6) / 3;
  const stations = [
    { key: 'BARISTA' as const, label: 'Barista (Espresso & Beverages)', icon: 'Coffee' },
    { key: 'KITCHEN' as const, label: 'Kitchen (Hot Food & Sandwiches)', icon: 'Chef' },
    { key: 'BAKERY' as const, label: 'Bakery (Pastries & Desserts)', icon: 'Croissant' },
  ];

  stations.forEach((st, sIdx) => {
    const stX = margin + sIdx * (stationColWidth + 3);
    const load = metrics.stationLoads[st.key];
    const waitCount = load ? load.waitingCount : 0;
    const prepCount = load ? load.preparingCount : 0;
    const avgMins = load ? load.avgPrepMinutes : 0;
    const staff = load ? load.staffAssignedCount : 1;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(cardBorder[0], cardBorder[1], cardBorder[2]);
    doc.setLineWidth(0.3);
    doc.roundedRect(stX, y, stationColWidth, 20, 2, 2, 'FD');

    // Header strip
    doc.setFillColor(lightGrayBg[0], lightGrayBg[1], lightGrayBg[2]);
    doc.roundedRect(stX, y, stationColWidth, 6, 2, 2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
    doc.text(st.label, stX + 3, y + 4.2);

    // Metrics inside card
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(slateGray[0], slateGray[1], slateGray[2]);
    doc.text(`Active Queue:`, stX + 3, y + 10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
    doc.text(`${waitCount} wait • ${prepCount} prep`, stX + 22, y + 10);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(slateGray[0], slateGray[1], slateGray[2]);
    doc.text(`Avg Cycle:`, stX + 3, y + 14.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
    doc.text(`${avgMins} minutes`, stX + 22, y + 14.5);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(slateGray[0], slateGray[1], slateGray[2]);
    doc.text(`Staff Active:`, stX + 3, y + 18.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
    doc.text(`${staff} barista/cook`, stX + 22, y + 18.5);
  });

  y += 26;

  // 4. Section: Historical Sales & Order Trends Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
  doc.text(`Sales & Throughput History (${dateRange.label})`, margin, y);
  y += 4;

  // Table header
  const tableX = margin;
  const colW = {
    date: 35,
    day: 30,
    orders: 30,
    sales: 45,
    avgTicket: 42,
  };

  doc.setFillColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
  doc.rect(tableX, y, contentWidth, 7, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text('Date', tableX + 3, y + 4.8);
  doc.text('Day of Week', tableX + colW.date + 3, y + 4.8);
  doc.text('Orders', tableX + colW.date + colW.day + 3, y + 4.8);
  doc.text(`Total Sales (${activeStore.currencyCode})`, tableX + colW.date + colW.day + colW.orders + 3, y + 4.8);
  doc.text(`Average Ticket (${activeStore.currencyCode})`, tableX + colW.date + colW.day + colW.orders + colW.sales + 3, y + 4.8);

  y += 7;

  // Table rows
  const trendsToRender = filteredSalesTrends.length > 0 ? filteredSalesTrends : metrics.dailySalesTrends || [];
  let totalPeriodOrders = 0;
  let totalPeriodSales = 0;

  // Render max 14 rows per page to prevent overflow
  const rows = trendsToRender.slice(-14);

  rows.forEach((row, rIdx) => {
    totalPeriodOrders += row.orderCount;
    totalPeriodSales += row.totalSales;

    const isEven = rIdx % 2 === 0;
    if (isEven) {
      doc.setFillColor(248, 250, 252);
    } else {
      doc.setFillColor(255, 255, 255);
    }
    doc.rect(tableX, y, contentWidth, 6, 'F');

    // Horizontal divider
    doc.setDrawColor(241, 245, 249);
    doc.setLineWidth(0.2);
    doc.line(tableX, y + 6, tableX + contentWidth, y + 6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(slateGray[0], slateGray[1], slateGray[2]);
    doc.text(row.date, tableX + 3, y + 4.2);
    doc.text(row.dayName, tableX + colW.date + 3, y + 4.2);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
    doc.text(row.orderCount.toString(), tableX + colW.date + colW.day + 3, y + 4.2);
    doc.text(
      row.totalSales.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      tableX + colW.date + colW.day + colW.orders + 3,
      y + 4.2
    );
    doc.setFont('helvetica', 'normal');
    doc.text(
      row.averageTicket.toFixed(2),
      tableX + colW.date + colW.day + colW.orders + colW.sales + 3,
      y + 4.2
    );

    y += 6;
  });

  // Table Summary / Totals Row
  doc.setFillColor(241, 245, 249);
  doc.rect(tableX, y, contentWidth, 7, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(tableX, y, tableX + contentWidth, y);
  doc.line(tableX, y + 7, tableX + contentWidth, y + 7);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
  doc.text('Period Total / Avg', tableX + 3, y + 4.8);
  doc.text(`(${rows.length} days recorded)`, tableX + colW.date + 3, y + 4.8);
  doc.text(totalPeriodOrders.toString(), tableX + colW.date + colW.day + 3, y + 4.8);
  doc.text(
    totalPeriodSales.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    tableX + colW.date + colW.day + colW.orders + 3,
    y + 4.8
  );
  const overallAvgTicket = totalPeriodOrders > 0 ? totalPeriodSales / totalPeriodOrders : 0;
  doc.text(
    overallAvgTicket.toFixed(2),
    tableX + colW.date + colW.day + colW.orders + colW.sales + 3,
    y + 4.8
  );

  y += 12;

  // 5. Operational Notes / Recommendations Box
  doc.setFillColor(lightGrayBg[0], lightGrayBg[1], lightGrayBg[2]);
  doc.setDrawColor(cardBorder[0], cardBorder[1], cardBorder[2]);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentWidth, 18, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
  doc.text('OPERATIONAL SUMMARY & PRODUCTION HEALTH', margin + 4, y + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(slateGray[0], slateGray[1], slateGray[2]);
  const statusNote = metrics.delayedOrdersCount === 0
    ? `All production stations are performing within SLA thresholds with an average preparation cycle of ${metrics.avgPrepTimeMinutes} minutes.`
    : `Attention required: ${metrics.delayedOrdersCount} delayed order(s) currently detected exceeding standard lead times.`;
  doc.text(statusNote, margin + 4, y + 9.5);

  const trendNote = `Daily revenue trend is tracking at ${trendsPct.revenueTrendPct >= 0 ? '+' : ''}${trendsPct.revenueTrendPct.toFixed(1)}% vs previous day with ${totalOrdersToday} total orders registered today.`;
  doc.text(trendNote, margin + 4, y + 14);

  // 6. Footer
  const footerY = pageHeight - margin - 2;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(margin, footerY - 3, pageWidth - margin, footerY - 3);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text('Coffee POS Operations Monitor • Confidential Internal Management Document', margin, footerY);
  doc.text(`Page 1 of 1 • System ID: ${activeStore.code}`, pageWidth - margin - 38, footerY);

  // Save the PDF
  const safeDate = new Date().toISOString().slice(0, 10);
  doc.save(`production-analytics-summary-${activeStore.code.toLowerCase()}-${safeDate}.pdf`);
}
