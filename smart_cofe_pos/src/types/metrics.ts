import { LocalizedText } from './locale';
import { ProductionStation } from './order';

export interface StationQueueLoad {
  station: ProductionStation;
  waitingCount: number;
  preparingCount: number;
  avgPrepMinutes: number;
  staffAssignedCount: number;
}

export interface DailySalesTrend {
  date: string;
  label: string;
  dayName: string;
  totalSales: number;
  orderCount: number;
  averageTicket: number;
}

export interface TopSellingProduct {
  productId: string;
  sku: string;
  name: LocalizedText;
  station: ProductionStation;
  imageUrl?: string;
  categoryName?: LocalizedText;
  basePrice: number;
  quantitySold: number;
  totalRevenue: number;
  percentageOfTopSold: number;
}

export interface ProductionMetrics {
  storeId: string;
  timestamp: string;
  waitingOrdersCount: number;
  preparingOrdersCount: number;
  readyOrdersCount: number;
  completedTodayCount: number;
  cancelledTodayCount: number;
  totalOrdersToday?: number;
  totalRevenueToday: number;
  currencyCode: string;
  avgPrepTimeMinutes: number;
  oldestWaitingMinutes: number;
  delayedOrdersCount: number;
  stationLoads: Record<ProductionStation, StationQueueLoad>;
  dailySalesTrends: DailySalesTrend[];
  topSellingProducts?: TopSellingProduct[];
}

export interface PerformanceAlert {
  date: string;
  label: string;
  dayName: string;
  totalSales: number;
  orderCount: number;
  averageTicket: number;
  monthlyAverage: number;
  deviationPercentage: number;
  direction: 'SURGE' | 'SLUMP';
  severity: 'MODERATE' | 'SIGNIFICANT' | 'EXTREME';
  primaryDriver: string;
  contextNote: string;
  actionableRecommendation: string;
  reviewed?: boolean;
  staffComment?: string;
}
