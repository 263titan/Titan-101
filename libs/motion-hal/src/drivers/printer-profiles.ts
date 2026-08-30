// Printer profiles for raster print devices.
//
// These describe printhead hardware mechanics (channels, nozzles, native
// resolutions, VSDT drop volumes) and connection pinning (USB VID/PID, TCP
// port, wire protocol). This is the printer analogue of cutter-profiles.ts.
//
// NOTE ON DROP VOLUMES: values are standardized to match Rust `titan-rip`'s
// `media_profile.rs` / `TitanPrintProfile::default_for_head("Epson_XP600")`
// so the motion-HAL profile and the RIP engine's drop-volume LUT agree
// (small = 4.5 pL, medium = 9.0 pL, large = 20.0 pL).

export interface DropVolumeSpec {
  /** 0.0 pL — nozzle not fired. */
  off: number;
  /** VSDT `0b01` waveform (small drop). */
  small: number;
  /** VSDT `0b10` waveform (medium drop). */
  medium: number;
  /** VSDT `0b11` waveform (large drop). */
  large: number;
}

export interface PrintheadSpec {
  headModel: string;
  channelCount: number;
  nozzlesPerChannel: number;
  totalNozzles: number;
  nativeResolutionsDpi: number[];
  defaultChannels: string[];
  dropVolumesPl: DropVolumeSpec;
}

export interface PrinterUsbPinning {
  /** Lower-case hex VID without leading 0x (e.g. "04b4"). */
  vendorId: string;
  /** Lower-case hex PID without leading 0x (e.g. "5448"). */
  productId: string;
}

export type PrinterWireProtocol = 'hoson-tcp' | 'byhx-tcp' | 'raw-raster';

export interface ExtendedPrinterProfile {
  id: string;
  brand: string;
  model: string;
  category: 'printer';
  printhead: PrintheadSpec;
  usbPinning?: PrinterUsbPinning;
  defaultPort: number;
  protocol: PrinterWireProtocol;
  maxPrintWidthMm: number;
}

export const PRINTER_PROFILES: Record<string, ExtendedPrinterProfile> = {
  'hoson-xp600': {
    id: 'hoson-xp600',
    brand: 'Hoson',
    model: 'XP600-V3',
    category: 'printer',
    printhead: {
      headModel: 'Epson XP600 (FA09050)',
      channelCount: 6,
      nozzlesPerChannel: 180,
      totalNozzles: 1080,
      nativeResolutionsDpi: [720, 1080, 1440],
      // 6-channel default: CMYK + dual white (spot/varnish variants possible).
      defaultChannels: ['Cyan', 'Magenta', 'Yellow', 'Black', 'White1', 'White2'],
      dropVolumesPl: {
        off: 0.0,
        small: 4.5,
        medium: 9.0,
        large: 20.0,
      },
    },
    usbPinning: {
      vendorId: '04b4',
      productId: '5448',
    },
    defaultPort: 9100,
    protocol: 'hoson-tcp',
    maxPrintWidthMm: 1600,
  },
};

export function getExtendedPrinterProfileByModel(
  modelId: string,
): ExtendedPrinterProfile | undefined {
  const normalize = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, '-');
  const needle = normalize(modelId);
  return (
    PRINTER_PROFILES[needle] ||
    Object.values(PRINTER_PROFILES).find(
      (p) =>
        normalize(p.model) === needle ||
        normalize(`${p.brand}-${p.model}`) === needle ||
        normalize(`${p.brand} ${p.model}`) === needle,
    )
  );
}

export function getExtendedPrinterProfileById(
  profileId: string,
): ExtendedPrinterProfile | undefined {
  return PRINTER_PROFILES[profileId];
}

export function findExtendedPrinterProfileByUsbId(
  vendorId: number | string,
  productId: number | string,
): ExtendedPrinterProfile | undefined {
  const clean = (id: number | string): string =>
    id.toString(16).toLowerCase().replace(/^0x/, '').padStart(4, '0');
  const vid = clean(vendorId);
  const pid = clean(productId);
  return Object.values(PRINTER_PROFILES).find(
    (p) =>
      p.usbPinning &&
      p.usbPinning.vendorId.toLowerCase() === vid &&
      p.usbPinning.productId.toLowerCase() === pid,
  );
}

export function getAllExtendedPrinterProfiles(): ExtendedPrinterProfile[] {
  return Object.values(PRINTER_PROFILES);
}
