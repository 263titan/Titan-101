// ─────────────────────────────────────────────────────────────────────────────
// Titan WebSocket Client
// Auto-reconnecting, typed WebSocket client for real-time UI updates.
// ─────────────────────────────────────────────────────────────────────────────
import WebSocket from 'ws';
import { createLogger } from '@titan/common';

const log = createLogger('ws-client');

export type WsMessageHandler<T = unknown> = (data: T) => void;
export type WsStatusHandler = (status: 'connected' | 'disconnected' | 'reconnecting') => void;

export interface WsClientOptions {
  url: string;
  getAccessToken?: () => string | null | undefined;
  pingIntervalMs?: number;
  reconnectDelayMs?: number;
  maxReconnectAttempts?: number;
}

export class WsClient {
  private ws: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private intentionallyClosed = false;

  private readonly handlers = new Map<string, Set<WsMessageHandler>>();
  private readonly statusHandlers = new Set<WsStatusHandler>();
  private readonly pingInterval:         number;
  private readonly reconnectDelay:       number;
  private readonly maxReconnectAttempts: number;

  constructor(private readonly opts: WsClientOptions) {
    this.pingInterval         = opts.pingIntervalMs      ?? 30_000;
    this.reconnectDelay       = opts.reconnectDelayMs    ?? 2_000;
    this.maxReconnectAttempts = opts.maxReconnectAttempts ?? 10;
  }

  connect(): void {
    this.intentionallyClosed = false;
    this._connect();
  }

  disconnect(): void {
    this.intentionallyClosed = true;
    this._cleanup();
    this.ws?.close();
    this.ws = null;
  }

  /** Subscribe to a typed message event. Returns unsubscribe fn. */
  on<T = unknown>(event: string, handler: WsMessageHandler<T>): () => void {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(handler as WsMessageHandler);
    return () => this.handlers.get(event)?.delete(handler as WsMessageHandler);
  }

  /** Subscribe to connection status changes. */
  onStatus(handler: WsStatusHandler): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  send(event: string, data: unknown): void {
    if (this.ws?.readyState !== WebSocket.OPEN) {
      log.warn('WS send attempted while not connected', { event });
      return;
    }
    this.ws.send(JSON.stringify({ event, data }));
  }

  get isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  private _connect(): void {
    const token = this.opts.getAccessToken?.();
    const url = token
      ? `${this.opts.url}?token=${encodeURIComponent(token)}`
      : this.opts.url;

    this.ws = new WebSocket(url);

    this.ws.on('open', () => {
      log.info('WebSocket connected', { url: this.opts.url });
      this.reconnectAttempts = 0;
      this._startPing();
      this._emitStatus('connected');
    });

    this.ws.on('message', (raw: WebSocket.RawData) => {
      try {
        const payload = JSON.parse(raw.toString()) as { event: string; data: unknown };
        const set = this.handlers.get(payload.event);
        if (set) {
          for (const handler of set) handler(payload.data);
        }
        // Also emit to '*' wildcard handlers
        const wildcard = this.handlers.get('*');
        if (wildcard) {
          for (const handler of wildcard) handler(payload);
        }
      } catch {
        log.warn('WS received unparseable message');
      }
    });

    this.ws.on('close', (code, reason) => {
      log.info('WebSocket closed', { code, reason: reason.toString() });
      this._cleanup();
      this._emitStatus('disconnected');
      if (!this.intentionallyClosed) this._scheduleReconnect();
    });

    this.ws.on('error', (err) => {
      log.error('WebSocket error', err instanceof Error ? err : new Error(String(err)));
    });

    this.ws.on('pong', () => {
      log.trace('WS pong received');
    });
  }

  private _startPing(): void {
    this.pingTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.ping();
      }
    }, this.pingInterval);
  }

  private _cleanup(): void {
    if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
  }

  private _scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      log.error('WS max reconnect attempts reached', undefined, { url: this.opts.url });
      return;
    }
    const delay = this.reconnectDelay * Math.pow(1.5, this.reconnectAttempts);
    this.reconnectAttempts++;
    this._emitStatus('reconnecting');
    log.info('WS reconnecting', { attempt: this.reconnectAttempts, delayMs: delay });
    this.reconnectTimer = setTimeout(() => this._connect(), delay);
  }

  private _emitStatus(status: 'connected' | 'disconnected' | 'reconnecting'): void {
    for (const h of this.statusHandlers) h(status);
  }
}
