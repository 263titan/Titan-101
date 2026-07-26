// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon — Service Registry & IPC Server
// Named-pipe / Unix socket IPC for apps to discover service endpoints.
// ─────────────────────────────────────────────────────────────────────────────
import net from 'net';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createLogger, now } from '@titan/common';

const log = createLogger('titandaemon:ipc');

const SOCKET_PATH = process.platform === 'win32'
  ? '\\\\.\\pipe\\titan-daemon'
  : path.join(os.tmpdir(), 'titan-daemon.sock');

export interface ServiceRegistration {
  name:        string;
  port:        number;
  pid:         number;
  registeredAt: string;
  status:      'running' | 'stopped' | 'error';
  lastHeartbeat: string;
}

export interface IpcMessage {
  type:    string;
  payload: unknown;
  reqId:   string;
}

export interface IpcResponse {
  reqId:   string;
  success: boolean;
  data?:   unknown;
  error?:  string;
}

export class DaemonIpcServer {
  private server: net.Server | null = null;
  private readonly registry = new Map<string, ServiceRegistration>();

  start(): Promise<void> {
    // Remove stale socket
    if (process.platform !== 'win32' && fs.existsSync(SOCKET_PATH)) {
      fs.unlinkSync(SOCKET_PATH);
    }

    this.server = net.createServer((socket) => {
      log.debug('IPC client connected');
      let buffer = '';

      socket.on('data', (chunk: Buffer) => {
        buffer += chunk.toString();
        const messages = buffer.split('\n');
        buffer = messages.pop() ?? '';

        for (const raw of messages) {
          if (!raw.trim()) continue;
          try {
            const msg = JSON.parse(raw) as IpcMessage;
            const response = this._handleMessage(msg);
            socket.write(JSON.stringify(response) + '\n');
          } catch (e) {
            socket.write(JSON.stringify({
              reqId: 'unknown', success: false,
              error: `Parse error: ${String(e)}`,
            } satisfies IpcResponse) + '\n');
          }
        }
      });

      socket.on('error', (err) => log.error('IPC socket error', err));
      socket.on('close', () => log.debug('IPC client disconnected'));
    });

    return new Promise((resolve, reject) => {
      this.server!.listen(SOCKET_PATH, () => {
        log.info('TitanDaemon IPC listening', { path: SOCKET_PATH });
        resolve();
      });
      this.server!.on('error', reject);
    });
  }

  private _handleMessage(msg: IpcMessage): IpcResponse {
    const { type, payload, reqId } = msg;

    switch (type) {
      case 'register-service': {
        const reg = payload as Omit<ServiceRegistration, 'registeredAt' | 'lastHeartbeat'>;
        this.registry.set(reg.name, {
          ...reg,
          registeredAt:  now(),
          lastHeartbeat: now(),
        });
        log.info('Service registered', { name: reg.name, port: reg.port });
        return { reqId, success: true, data: { registered: true } };
      }

      case 'get-registry': {
        const services = Object.fromEntries(this.registry.entries());
        return { reqId, success: true, data: services };
      }

      case 'get-service': {
        const { name } = payload as { name: string };
        const svc = this.registry.get(name);
        if (!svc) return { reqId, success: false, error: `Service '${name}' not registered` };
        return { reqId, success: true, data: svc };
      }

      case 'heartbeat': {
        const { name } = payload as { name: string };
        const svc = this.registry.get(name);
        if (svc) svc.lastHeartbeat = now();
        return { reqId, success: true, data: { heartbeat: true } };
      }

      case 'deregister-service': {
        const { name } = payload as { name: string };
        this.registry.delete(name);
        log.info('Service deregistered', { name });
        return { reqId, success: true };
      }

      case 'ping':
        return { reqId, success: true, data: { pong: true, timestamp: now() } };

      default:
        return { reqId, success: false, error: `Unknown IPC message type: ${type}` };
    }
  }

  /** Stale service detection: mark services as stopped if no heartbeat for > 30s */
  checkStaleServices(): void {
    const staleThresholdMs = 30_000;
    for (const [name, svc] of this.registry.entries()) {
      const lastHeartbeat = new Date(svc.lastHeartbeat).getTime();
      if (Date.now() - lastHeartbeat > staleThresholdMs && svc.status === 'running') {
        log.warn('Stale service detected', { name, lastHeartbeat: svc.lastHeartbeat });
        svc.status = 'stopped';
      }
    }
  }

  getRegistry(): Map<string, ServiceRegistration> {
    return this.registry;
  }

  stop(): void {
    this.server?.close();
    if (process.platform !== 'win32' && fs.existsSync(SOCKET_PATH)) {
      fs.unlinkSync(SOCKET_PATH);
    }
    log.info('TitanDaemon IPC stopped');
  }
}

// ── IPC Client (used by apps to talk to daemon) ───────────────────────────────
export class DaemonIpcClient {
  private socket: net.Socket | null = null;
  private readonly pending = new Map<string, {
    resolve: (value: unknown) => void;
    reject: (reason?: unknown) => void;
    timeout: ReturnType<typeof setTimeout>;
  }>();
  private buffer = '';

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket = net.createConnection(SOCKET_PATH);
      this.socket.on('connect', resolve);
      this.socket.on('error', reject);
      this.socket.on('data', (chunk: Buffer) => {
        this.buffer += chunk.toString();
        const messages = this.buffer.split('\n');
        this.buffer = messages.pop() ?? '';
        for (const raw of messages) {
          if (!raw.trim()) continue;
          try {
            const res = JSON.parse(raw) as IpcResponse;
            const pending = this.pending.get(res.reqId);
            if (!pending) continue;
            this.pending.delete(res.reqId);
            clearTimeout(pending.timeout);
            if (res.success) pending.resolve(res.data);
            else pending.reject(new Error(res.error ?? 'IPC error'));
          } catch { /* ignore */ }
        }
      });
    });
  }

  send<T>(type: string, payload: unknown = {}): Promise<T> {
    return new Promise((resolve, reject) => {
      const reqId = Math.random().toString(36).slice(2);
      const timeout = setTimeout(() => {
        if (this.pending.delete(reqId)) {
          reject(new Error(`IPC timeout for '${type}'`));
        }
      }, 5_000);
      this.pending.set(reqId, {
        resolve: (value) => resolve(value as T),
        reject,
        timeout,
      });
      this.socket?.write(JSON.stringify({ type, payload, reqId } satisfies IpcMessage) + '\n');
    });
  }

  async getServicePort(name: string): Promise<number> {
    const svc = await this.send<ServiceRegistration>('get-service', { name });
    return svc.port;
  }

  disconnect(): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout);
      pending.reject(new Error('IPC client disconnected'));
    }
    this.pending.clear();
    this.socket?.destroy();
    this.socket = null;
  }
}
