export type ReorderUrgency = 'URGENT_REORDER' | 'REORDER_SOON' | 'OPTIMAL' | 'OVERSTOCKED';

export interface InventoryPredictionItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  currentStock: number;
  availableStock: number;
  minThreshold: number;
  avgDailyBurnRate: number;
  projectedPeakBurnRate: number;
  daysOfStockRemaining: number;
  suggestedReorderPoint: number;
  suggestedReorderQuantity: number;
  urgencyStatus: ReorderUrgency;
  costPerUnit: number;
  estimatedReorderCost: number;
  stockoutRiskDate: string;
  aiReasoning: string;
  actionableAdvice: string;
  consumptionTrendPct: number;
}

export interface InventoryPredictionSummary {
  generatedAt: string;
  forecastHorizonDays: number;
  leadTimeDays: number;
  safetyBufferMultiplier: number;
  projectedPeakDemandDay: string;
  overallRiskLevel: 'CRITICAL' | 'ELEVATED' | 'STABLE';
  totalCriticalItems: number;
  totalReorderSoonItems: number;
  totalEstimatedReorderCost: number;
  currencyCode: string;
  aiExecutiveInsight: string;
  modelUsed: string;
  items: InventoryPredictionItem[];
}

export interface PredictInventoryRequest {
  storeId: string;
  storeCode?: string;
  forecastHorizonDays?: number;
  leadTimeDays?: number;
  safetyBufferMultiplier?: number;
  inventoryBalances?: Array<{
    id: string;
    sku: string;
    name: string;
    category: string;
    unit: string;
    currentStock: number;
    availableStock: number;
    minThreshold: number;
    costPerUnit: number;
  }>;
  dailySalesTrends?: Array<{
    date: string;
    dayName: string;
    totalSales: number;
    orderCount: number;
    averageTicket: number;
  }>;
  topSellingProducts?: Array<{
    productId: string;
    sku: string;
    name: string;
    station: string;
    quantitySold: number;
    totalRevenue: number;
  }>;
}

export interface PurchaseOrderItem {
  sku: string;
  name: string;
  category: string;
  unit: string;
  currentStock: number;
  suggestedQuantity: number;
  orderQuantity: number;
  costPerUnit: number;
  lineTotal: number;
  supplierNotes?: string;
}
