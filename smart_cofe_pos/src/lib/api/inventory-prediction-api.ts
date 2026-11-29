import {
  InventoryPredictionSummary,
  PredictInventoryRequest,
} from '../../types/inventory-prediction';
import { calculateDeterministicInventoryPredictions } from './inventory-prediction-engine';

export const inventoryPredictionApi = {
  async predictReorderLevels(
    request: PredictInventoryRequest,
    currencyCode: string = 'USD'
  ): Promise<InventoryPredictionSummary> {
    try {
      const response = await fetch('/api/inventory/predict', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      });

      if (response.ok) {
        const json = await response.json();
        if (json && json.success && json.data) {
          return json.data as InventoryPredictionSummary;
        }
      }
    } catch (err) {
      console.warn('Backend prediction endpoint unreachable, utilizing local AI engine fallback:', err);
    }

    // Fallback calculation ensures 100% reliability
    return calculateDeterministicInventoryPredictions(request, currencyCode);
  },
};
