/**
 * Production-queue UI types (Checkpoint 13). These mirror the authoritative
 * backend production responses — a station queue is a list of PRODUCTION TICKETS,
 * each carrying the ticket items that station must prepare. They deliberately do
 * NOT carry order-level fields the production endpoints do not return (customer
 * name, table, money): the KDS/BDS must never fabricate them.
 */

export type TicketStatus = 'PENDING' | 'PREPARING' | 'READY' | 'CANCELLED';

export interface StationTicketItem {
  ticketItemId: string;
  productName: string;
  quantity: number;
  customizationSummary: string | null;
  status: TicketStatus;
  startedAt: string | null;
  readyAt: string | null;
  version: number;
}

export interface StationTicket {
  ticketId: string;
  ticketNumber: string;
  orderId: string;
  storeId: string;
  stationType: string;
  status: TicketStatus;
  priority: string;
  queuedAt: string;
  items: StationTicketItem[];
  version: number;
}

/** A production station discovered from the branch (stationType routes work). */
export interface ProductionStationInfo {
  stationId: string;
  storeId: string;
  stationCode: string;
  stationName: string;
  stationType: string;
  displayOrder: number;
  active: boolean;
  version: number;
}
