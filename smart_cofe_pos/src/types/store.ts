import { LocalizedText } from './locale';

export interface Store {
  id: string;
  code: string;
  name: LocalizedText;
  address: LocalizedText;
  phone: string;
  currencyCode: 'USD' | 'KHR' | 'VND' | 'IDR';
  timezone: string;
  isOpen: boolean;
  taxRatePercent: number; // e.g. 10 for 10%
  exchangeRateToUSD?: number; // for dual-currency checkout in Cambodia (e.g., 4100 KHR per USD)
  receiptHeader?: LocalizedText;
  receiptFooter?: LocalizedText;
}

export interface StoreOpeningStatus {
  storeId: string;
  isOpen: boolean;
  openTime: string;
  closeTime: string;
}
