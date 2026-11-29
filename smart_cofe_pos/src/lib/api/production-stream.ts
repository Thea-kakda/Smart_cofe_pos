/**
 * Minimal STOMP 1.2 client over the native browser WebSocket (Checkpoint 13).
 *
 * The POS must reuse the EXISTING Spring STOMP backend — it does not invent a
 * second real-time system. Spring's broker speaks plain STOMP frames over the
 * `/ws` WebSocket endpoint, so a tiny framing client is enough and avoids adding
 * a runtime dependency (and its supply/version surface) to the app.
 *
 * Auth: a browser cannot set an `Authorization` header on a WebSocket upgrade, so
 * the short-lived access token is carried as `?access_token=` on the connect URL.
 * The backend verifies it with the same JwtDecoder as an HTTP bearer token (see
 * WebSocketAuthHandshakeInterceptor) and enforces store access per SUBSCRIBE. The
 * token is read from the in-memory store only — never persisted.
 *
 * Robustness: reconnect with exponential backoff, re-subscribe every active
 * destination after a reconnect, and expose connection status so the UI can show
 * a truthful badge and fall back to polling. This client is a HINT TRANSPORT only:
 * it never mutates queue data itself — consumers refetch the authoritative REST
 * queue when an event arrives (see useProductionQueue).
 */

import { RealtimeConnectionStatus } from '../../types/stream';
import { API_BASE_URL, getAccessToken } from './http';

type MessageHandler = (body: string) => void;
type StatusHandler = (status: RealtimeConnectionStatus) => void;

interface Subscription {
  id: string;
  destination: string;
  handler: MessageHandler;
}

const NULL = '\u0000';
const ESCAPES: Record<string, string> = { '\\n': '\n', '\\r': '\r', '\\c': ':', '\\\\': '\\' };

function unescapeHeader(value: string): string {
  return value.replace(/\\[nrc\\]/g, (seq) => ESCAPES[seq] ?? seq);
}

/** Decode a raw STOMP frame (command, headers, body). */
function parseFrame(raw: string): { command: string; headers: Record<string, string>; body: string } | null {
  // Strip leading control/newline noise between frames.
  const frame = raw.replace(/^(?:\r?\n|\0)+/, '');
  if (!frame) return null;
  const headerEnd = frame.indexOf('\n\n');
  const headAndBody = headerEnd === -1 ? frame : frame.slice(0, headerEnd);
  const body = headerEnd === -1 ? '' : frame.slice(headerEnd + 2).replace(/\0+$/, '');
  const lines = headAndBody.split(/\r?\n/);
  const command = (lines[0] ?? '').trim();
  if (!command) return null;
  const headers: Record<string, string> = {};
  for (let i = 1; i < lines.length; i += 1) {
    const colon = lines[i].indexOf(':');
    if (colon <= 0) continue;
    headers[lines[i].slice(0, colon).trim()] = unescapeHeader(lines[i].slice(colon + 1).trim());
  }
  return { command, headers, body };
}

function buildFrame(command: string, headers: Record<string, string>, body = ''): string {
  let out = command + '\n';
  for (const [k, v] of Object.entries(headers)) out += `${k}:${v}\n`;
  return out + '\n' + body + NULL;
}

class ProductionStompClient {
  private socket: WebSocket | null = null;
  private url = '';
  private connected = false;
  private manuallyClosed = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectDelay = 1000;
  private subId = 0;
  private subs = new Map<string, Subscription>();
  private status: RealtimeConnectionStatus = 'DISCONNECTED';
  private statusListeners = new Set<StatusHandler>();

  getStatus(): RealtimeConnectionStatus {
    return this.status;
  }

  onStatusChange(handler: StatusHandler): () => void {
    this.statusListeners.add(handler);
    handler(this.status);
    return () => {
      this.statusListeners.delete(handler);
    };
  }

  private setStatus(next: RealtimeConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.statusListeners.forEach((h) => h(next));
  }

  /** Absolute or same-origin ws:// URL for the backend STOMP broker. */
  private resolveUrl(): string {
    const token = getAccessToken();
    const tokenSuffix = token ? `?access_token=${encodeURIComponent(token)}` : '';
    const explicit = (import.meta.env.VITE_WS_URL ?? '').toString().trim();
    if (explicit) {
      const base = explicit.replace(/\/+$/, '');
      return `${base}${base.includes('?') ? '&' : '?'}${token ? `access_token=${encodeURIComponent(token)}` : ''}`;
    }
    if (API_BASE_URL) {
      const wsBase = API_BASE_URL.replace(/^http/, 'ws');
      return `${wsBase}/ws${tokenSuffix}`;
    }
    // Development default: the app is served on a Vite/Express dev port while the
    // backend STOMP broker lives on :8080. WebSockets are not subject to HTTP CORS;
    // the backend's allowed-origin list governs (localhost / 127.0.0.1 wildcards).
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    return `${proto}://${window.location.hostname}:8080/ws${tokenSuffix}`;
  }

  connect(): void {
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.manuallyClosed = false;
    this.url = this.resolveUrl();
    this.setStatus(this.status === 'CONNECTED' ? 'CONNECTED' : this.reconnectDelay > 1000 ? 'RECONNECTING' : 'CONNECTING');
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
    let buffer = '';

    socket.onopen = () => {
      const token = getAccessToken();
      const headers: Record<string, string> = { 'accept-version': '1.2', host: 'smart-coffee-pos' };
      if (token) headers.Authorization = `Bearer ${token}`;
      socket.send(buildFrame('CONNECT', headers));
    };

    socket.onmessage = (evt) => {
      buffer += typeof evt.data === 'string' ? evt.data : '';
      let idx = buffer.indexOf(NULL);
      while (idx !== -1) {
        const raw = buffer.slice(0, idx + 1);
        buffer = buffer.slice(idx + 1);
        this.handleFrame(parseFrame(raw));
        idx = buffer.indexOf(NULL);
      }
    };

    socket.onclose = () => {
      this.connected = false;
      this.socket = null;
      if (this.manuallyClosed) {
        this.setStatus('DISCONNECTED');
        return;
      }
      this.setStatus('RECONNECTING');
      this.scheduleReconnect();
    };

    socket.onerror = () => {
      // onclose follows on failure; nothing extra to do but ensure a retry.
      try {
        socket.close();
      } catch {
        /* ignore */
      }
    };
  }

  private handleFrame(frame: ReturnType<typeof parseFrame>): void {
    if (!frame) return;
    if (frame.command === 'CONNECTED') {
      this.connected = true;
      this.reconnectDelay = 1000;
      this.setStatus('CONNECTED');
      // (Re)subscribe every active destination after a (re)handshake.
      this.subs.forEach((sub) => this.sendSubscribe(sub));
      return;
    }
    if (frame.command === 'MESSAGE') {
      const sub = this.subs.get(frame.headers.subscription ?? '');
      if (sub) sub.handler(frame.body);
      return;
    }
    if (frame.command === 'ERROR') {
      // A frame error (e.g. auth rejected) must not crash the board; the consumer
      // polling fallback keeps data authoritative. Mark degraded and retry.
      this.setStatus('RECONNECTING');
      return;
    }
  }

  private sendSubscribe(sub: Subscription): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(buildFrame('SUBSCRIBE', { id: sub.id, destination: sub.destination, ack: 'auto' }));
    }
  }

  /** Subscribe to a broker destination. Returns an unsubscribe function. */
  subscribe(destination: string, handler: MessageHandler): () => void {
    this.subId += 1;
    const sub: Subscription = { id: `sub-${this.subId}`, destination, handler };
    this.subs.set(sub.id, sub);
    if (this.connected) this.sendSubscribe(sub);
    return () => {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.socket.send(buildFrame('UNSUBSCRIBE', { id: sub.id }));
      }
      this.subs.delete(sub.id);
    };
  }

  private scheduleReconnect(): void {
    if (this.manuallyClosed || this.reconnectTimer) return;
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, 30000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  disconnect(): void {
    this.manuallyClosed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.subs.clear();
    this.connected = false;
    if (this.socket) {
      try {
        if (this.socket.readyState === WebSocket.OPEN) this.socket.send(buildFrame('DISCONNECT', { receipt: 'bye' }));
        this.socket.close();
      } catch {
        /* ignore */
      }
      this.socket = null;
    }
    this.setStatus('DISCONNECTED');
  }
}

/** App-wide singleton so every board shares one broker connection. */
export const productionStream = new ProductionStompClient();
