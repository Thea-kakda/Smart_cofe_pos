import { LocalizedText } from './locale';

export type InventoryMovementType = 'STOCK_IN' | 'ADJUSTMENT' | 'RETURN' | 'DAMAGE';

export interface InventoryBalance {
  id: string;
  storeId: string;
  sku: string;
  name: LocalizedText;
  category: string;
  unit: string;
  currentStock: number;
  reservedStock: number;
  availableStock: number;
  minThreshold: number;
  isLowStock: boolean;
  costPerUnit: number;
  lastUpdated: string;
}

export interface InventoryTransaction {
  id: string;
  storeId: string;
  sku: string;
  type: InventoryMovementType;
  quantityDelta: number;
  reason: string;
  performedBy: string;
  timestamp: string;
}
