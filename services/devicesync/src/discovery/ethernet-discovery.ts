import * as net from 'net';
import * as os from 'os';

export interface DiscoveredEthernetDevice {
  address: string;
  port: number;
  vendor?: string;
}

const PROBE_PORT = 9100;
const PROBE_TIMEOUT_MS = 250;
const MAX_PROBE_CONCURRENCY = 64;
const MAX_HOSTS = 512;
const CACHE_TTL_MS = 10_000;
let cache: { at: number; devices: DiscoveredEthernetDevice[] } | null = null;

function localIPv4Cidrs(): Array<{ ip: string; bits: number }> {
  const results: Array<{ ip: string; bits: number }> = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const iface of list ?? []) {
      if (iface.family !== 'IPv4' || iface.internal) continue;
      const bits = Number(iface.cidr?.split('/')[1] ?? '0');
      if (bits < 16) continue;
      results.push({ ip: iface.address, bits });
    }
  }
  return results;
}

function cidrHosts(ip: string, bits: number): string[] {
  const ipInt = ip.split('.').reduce((acc, octet) => ((acc << 8) + Number(octet)) >>> 0, 0) >>> 0;
  const mask = bits === 0 ? 0 : (0xFFFFFFFF << (32 - bits)) >>> 0;
  const base = (ipInt & mask) >>> 0;
  const size = 2 ** (32 - bits);
  const start = base + 1;
  const end = Math.min(base + size - 2, start + MAX_HOSTS - 1);
  const hosts: string[] = [];
  for (let hostInt = start; hostInt <= end && hosts.length < MAX_HOSTS; hostInt++) {
    hosts.push([(hostInt >>> 24) & 255, (hostInt >>> 16) & 255, (hostInt >>> 8) & 255, hostInt & 255].join('.'));
  }
  return hosts;
}

function probePort(host: string, port: number, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const done = (open: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
    socket.connect(port, host);
  });
}

async function probeAll(hosts: string[], port: number): Promise<DiscoveredEthernetDevice[]> {
  const found: DiscoveredEthernetDevice[] = [];
  for (let i = 0; i < hosts.length; i += MAX_PROBE_CONCURRENCY) {
    const batch = hosts.slice(i, i + MAX_PROBE_CONCURRENCY);
    const open = await Promise.all(batch.map((host) => probePort(host, port, PROBE_TIMEOUT_MS)));
    open.forEach((isOpen, index) => {
      if (isOpen) found.push({ address: batch[index]!, port });
    });
  }
  return found;
}

/** Enumerate LAN hosts with an open raw-print port by probing the live subnet. */
export class EthernetDiscovery {
  async scan(_subnet?: string): Promise<DiscoveredEthernetDevice[]> {
    if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.devices;
    try {
      let hosts: string[] = [];
      if (_subnet) {
        const [ip, bitsStr] = _subnet.split('/');
        if (ip && bitsStr) hosts = cidrHosts(ip, Number(bitsStr));
      } else {
        for (const { ip, bits } of localIPv4Cidrs()) hosts = hosts.concat(cidrHosts(ip, bits));
      }
      const devices = hosts.length > 0 ? await probeAll(hosts.slice(0, MAX_HOSTS), PROBE_PORT) : [];
      cache = { at: Date.now(), devices };
      return devices;
    } catch {
      return [];
    }
  }
}
