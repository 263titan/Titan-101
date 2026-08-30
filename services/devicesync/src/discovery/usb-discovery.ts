import { execFile } from 'child_process';

export interface DiscoveredDevice {
  vendorId: number;
  productId: number;
  serialNumber: string;
  address: string;
  productName?: string;
  /** COM port exposed by the device's serial interface, when present. */
  portPath?: string;
}

interface PnpRow {
  id?: string;
  name?: string;
}

interface PortRow {
  DeviceID?: string;
  Name?: string;
}

const CACHE_TTL_MS = 5000;
let cache: { at: number; devices: DiscoveredDevice[] } | null = null;

/**
 * Hoson XP600 printer USB pinning (Cypress FX2/FX3 class controller).
 *
 * DeviceSync discovered-device matching is profile-driven: the authoritative
 * pin lives in the motion-HAL printer profile (`ExtendedPrinterProfile.
 * usbPinning`), which `findExtendedPrinterProfileByUsbId` resolves during the
 * streamConnectedDevices sweep. This constant documents the pin for scan-side
 * consumers and must stay in sync with the profile.
 */
export const HOSON_PRINTER_USB_IDS = { vendorId: 0x04b4, productId: 0x5448 } as const;

function parseUsbInstanceId(instanceId: string): { vendorId: number; productId: number; serial?: string } | null {
  const match = instanceId.match(/^USB\\VID_([0-9A-F]{4})&PID_([0-9A-F]{4})(?:\\(.*))?$/i);
  const vendorHex = match?.[1];
  const productHex = match?.[2];
  if (!vendorHex || !productHex) return null;
  return {
    vendorId: Number.parseInt(vendorHex, 16),
    productId: Number.parseInt(productHex, 16),
    serial: match[3],
  };
}

function runPowerShell(script: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: 10_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (err, out) => (err ? reject(err) : resolve(out)),
    );
  });
}

/** Map USB serial interfaces AND usbprint virtual ports to their device paths.
 *  Cutters bound to the Windows usbprint class (AM.CO.ZA V-Smart / XILI boards)
 *  expose "USBPRINT\...\USB00x" entries instead of COM ports — those port names
 *  are what a RAW spooler write needs. */
async function resolveComPorts(): Promise<Map<string, string>> {
  const script =
    "Get-CimInstance -ClassName Win32_PnPEntity -Filter \"PNPClass='Ports' OR PNPClass='Printer'\" | " +
    'Select-Object -Property DeviceID, Name | ConvertTo-Json -Compress';
  const trimmed = (await runPowerShell(script)).trim();
  if (!trimmed) return new Map();
  const rows: PortRow | PortRow[] = JSON.parse(trimmed);
  const list = Array.isArray(rows) ? rows : [rows];

  const map = new Map<string, { comPort: string; serial?: string }>();
  for (const row of list) {
    if (!row.DeviceID) continue;
    const ids = parseUsbInstanceId(row.DeviceID);
    if (!ids) continue;
    // usbprint devices: the trailing segment of the DeviceID IS the port name.
    if (/^USBPRINT\\/i.test(row.DeviceID)) {
      const portMatch = row.DeviceID.match(/(USB\d{3})$/i);
      if (!portMatch) continue;
      const key = `${ids.vendorId.toString(16).padStart(4, '0')}:${ids.productId.toString(16).padStart(4, '0')}`;
      map.set(key, { comPort: portMatch[1]!.toUpperCase(), serial: ids.serial });
      continue;
    }
    const comMatch = row.Name?.match(/\((COM\d+)\)\s*$/i);
    if (!comMatch) continue;
    const key = `${ids.vendorId.toString(16).padStart(4, '0')}:${ids.productId.toString(16).padStart(4, '0')}`;
    map.set(key, { comPort: comMatch[1]!.toUpperCase(), serial: ids.serial });
  }
  const resolved = new Map<string, string>();
  for (const [vidPid, info] of map) resolved.set(`${vidPid}|${info.serial ?? ''}`, info.comPort);
  return resolved;
}

/** Enumerate present USB devices via the Windows PnP database (no native deps). */
async function scanWindows(): Promise<DiscoveredDevice[]> {
  const script =
    "Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -like 'USB\\VID_*' -and $_.InstanceId -notlike '*&MI_*' } | " +
    'ForEach-Object { [pscustomobject]@{ id = $_.InstanceId; name = $_.FriendlyName } } | ConvertTo-Json -Compress';

  const stdout = await runPowerShell(script);

  const trimmed = stdout.trim();
  if (!trimmed) return [];
  const rows: PnpRow | PnpRow[] = JSON.parse(trimmed);
  const list = Array.isArray(rows) ? rows : [rows];
  let comPorts = new Map<string, string>();
  try {
    comPorts = await resolveComPorts();
  } catch {
    // COM resolution is best-effort — devices still report without a port path.
  }

  const devices: DiscoveredDevice[] = [];
  const claimedKeys = new Set<string>();
  for (const row of list) {
    if (!row.id) continue;
    const ids = parseUsbInstanceId(row.id);
    if (!ids) continue;
    const segments = row.id.split('\\');
    const serialNumber = segments[segments.length - 1] || '';
    const vidPid = `${ids.vendorId.toString(16).padStart(4, '0')}:${ids.productId.toString(16).padStart(4, '0')}`;
    const exactKey = `${vidPid}|${serialNumber}`;
    const looseKey = `${vidPid}|`;
    const matchedKey = comPorts.has(exactKey) && !claimedKeys.has(exactKey)
      ? exactKey
      : [...comPorts.keys()].find((key) => key.startsWith(looseKey) && !claimedKeys.has(key));
    const portPath = matchedKey ? comPorts.get(matchedKey) : undefined;
    if (portPath && matchedKey) claimedKeys.add(matchedKey);
    devices.push({
      vendorId: ids.vendorId,
      productId: ids.productId,
      serialNumber,
      productName: row.name,
      address: `usb:${vidPid}`,
      ...(portPath ? { portPath } : {}),
    });
  }
  return devices;
}

export class UsbDiscovery {
  async scan(): Promise<DiscoveredDevice[]> {
    if (process.platform !== 'win32') return [];
    if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.devices;
    try {
      const devices = await scanWindows();
      cache = { at: Date.now(), devices };
      return devices;
    } catch {
      return [];
    }
  }
}
