/**
 * Authoritative production-queue hook (Checkpoint 13).
 *
 * Data model truth: the queue is ALWAYS read from GET /stores/{id}/production/
 * {stationType}. The STOMP stream is only a change HINT — when an event arrives
 * we refetch; we never splice event payloads into the list (a single item marked
 * ready does not even emit a per-item broker event unless the whole order turns
 * ready). Polling is the FALLBACK and runs only while the WebSocket is not
 * CONNECTED (blocked, unauthenticated, mid-reconnect); when the realtime link
 * is up, the hint-driven refetch is the sole refresh path — the two mechanisms
 * never fetch redundantly in parallel.
 *
 * Mutations (Start/Ready) hit the real ticket-item endpoints with a stable
 * Idempotency-Key per (item, action) so a double tap or a network retry cannot
 * create a duplicate production action, and are disabled while in flight.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { productionApi } from '../lib/api/api-client';
import { productionStream } from '../lib/api/production-stream';
import { ApiError } from '../lib/api/http';
import { ProductionStationInfo, StationTicket } from '../types/production';
import { RealtimeConnectionStatus } from '../types/stream';

const POLL_INTERVAL_MS = 12_000;

export interface ProductionQueueState {
  tickets: StationTicket[];
  station: ProductionStationInfo | null;
  isLoading: boolean;
  error: string | null;
  connectionStatus: RealtimeConnectionStatus;
  isPending: (ticketItemId: string) => boolean;
  startItem: (ticketItemId: string) => void;
  readyItem: (ticketItemId: string) => void;
  refetch: () => void;
}

/** Describes only what the backend guarantees; unknown types fall back to the label. */
const describeError = (err: unknown): string => {
  if (err instanceof ApiError) {
    if (err.status === 403) return 'You do not have production access at this branch.';
    if (err.status === 404) return 'This branch has no station configured for this display.';
    return `${err.code}: ${err.message}`;
  }
  return err instanceof Error ? err.message : 'Production queue request failed.';
};

export function useProductionQueue(storeId: string, stationType: string): ProductionQueueState {
  const [tickets, setTickets] = useState<StationTicket[]>([]);
  const [station, setStation] = useState<ProductionStationInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<RealtimeConnectionStatus>(
    productionStream.getStatus(),
  );
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());

  const pendingRef = useRef<Set<string>>(new Set());
  const idemKeys = useRef<Map<string, string>>(new Map());
  const aliveRef = useRef(true);

  const loadQueue = useCallback(async () => {
    try {
      const res = await productionApi.getQueue(storeId, stationType);
      if (!aliveRef.current) return;
      setTickets(res.data);
      setError(null);
    } catch (err) {
      if (!aliveRef.current) return;
      // A branch with no station of this type is a 404 — surface it as a clear
      // empty-state message rather than an unhandled crash, but keep the board usable.
      setError(describeError(err));
    } finally {
      if (aliveRef.current) setIsLoading(false);
    }
  }, [storeId, stationType]);

  // Discover the branch's real station for this type (name/code come from the server).
  const discoverStation = useCallback(async () => {
    try {
      const res = await productionApi.listStations(storeId);
      if (!aliveRef.current) return;
      setStation(res.data.find((s) => s.stationType === stationType) ?? null);
    } catch {
      // Discovery is best-effort; the queue GET is the authoritative gate.
      if (aliveRef.current) setStation(null);
    }
  }, [storeId, stationType]);

  const setPending = (id: string, on: boolean) => {
    const next = new Set(pendingRef.current);
    if (on) next.add(id);
    else next.delete(id);
    pendingRef.current = next;
    setPendingIds(next);
  };

  const mutate = useCallback(
    async (ticketItemId: string, action: 'start' | 'ready') => {
      if (pendingRef.current.has(ticketItemId)) return; // prevent duplicate submission
      setPending(ticketItemId, true);
      const keyId = `${action}:${ticketItemId}`;
      let key = idemKeys.current.get(keyId);
      if (!key) {
        key = (typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`) as string;
        idemKeys.current.set(keyId, key);
      }
      try {
        if (action === 'start') await productionApi.startItem(ticketItemId, key);
        else await productionApi.readyItem(ticketItemId, key);
        idemKeys.current.delete(keyId); // settled — a future re-Start is a new intent
        await loadQueue();
      } catch (err) {
        setError(describeError(err));
      } finally {
        setPending(ticketItemId, false);
      }
    },
    [loadQueue],
  );

  useEffect(() => {
    aliveRef.current = true;
    setIsLoading(true);
    setError(null);
    void discoverStation();
    void loadQueue();

    // STOMP hint: subscribe to this station's channel + the shared ready channel.
    // Any valid event for THIS store triggers an authoritative refetch.
    const lower = stationType.toLowerCase();
    const onEvent = (raw: string) => {
      try {
        const parsed = JSON.parse(raw) as { storeId?: string; type?: string };
        if (parsed.storeId && parsed.storeId !== storeId) return; // validate store scope
        void loadQueue();
      } catch {
        // Malformed hint — ignore the payload; polling keeps data correct.
      }
    };
    productionStream.connect();
    const unSubStation = productionStream.subscribe(`/topic/stores/${storeId}/production/${lower}`, onEvent);
    const unSubReady = productionStream.subscribe(`/topic/stores/${storeId}/production/ready`, onEvent);
    const unsubscribeStatus = productionStream.onStatusChange(setConnectionStatus);

    // Polling fallback ONLY while realtime is down (§10.11: WS and polling must
    // not run redundantly). The status effect below re-arms it on any drop.
    return () => {
      aliveRef.current = false;
      unSubStation();
      unSubReady();
      unsubscribeStatus();
    };
  }, [storeId, stationType, loadQueue, discoverStation]);

  // Fallback cadence while the STOMP link is not CONNECTED (covers transitions
  // that emit no broker event). Cleared the moment realtime comes back.
  useEffect(() => {
    if (connectionStatus === 'CONNECTED') return;
    const poll = window.setInterval(() => void loadQueue(), POLL_INTERVAL_MS);
    return () => window.clearInterval(poll);
  }, [connectionStatus, loadQueue]);

  return {
    tickets,
    station,
    isLoading,
    error,
    connectionStatus,
    isPending: (id: string) => pendingRef.current.has(id),
    startItem: (id: string) => void mutate(id, 'start'),
    readyItem: (id: string) => void mutate(id, 'ready'),
    refetch: () => void loadQueue(),
  };
}
