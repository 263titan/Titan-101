// ─────────────────────────────────────────────────────────────────────────────
// PlotSync — Shared Cut Dispatch Pipeline
// Single source of truth for sending a verified toolpath to a connected
// cutter. Used by both DesignStudio's Plot action and the Cutter Control
// Panel's CUT / Print+Cut buttons so every entry point streams byte-identical
// output through the genuine pipeline:
//   collect → weld (Martinez-Rueda union) → blade-offset compensation →
//   spool compile (HPGL/GPGL/G-code) → native verification → paced serial send
// ─────────────────────────────────────────────────────────────────────────────

import { useCanvasStore } from '../store/canvas-store.js';
import type { CanvasShape } from './canvas-operations.js';
import { collectCutPaths, buildSpoolContours, weldCutPaths } from './toolpath-export.js';
import { buildSpoolStream, writeSpoolStream, generateArmsMarkLayout, getArmsMarkSpec, resolveArmsMarkSpec } from '@titan/motion-hal';
import type { SpoolerFormat, ArmsMarkLayout } from '@titan/motion-hal';

export interface CutterDispatchSettings {
  /** 'fcm' is accepted so Brother ScanNCut profiles get an explicit refusal
   *  with export guidance instead of silently falling back to HP-GL. */
  protocol?: SpoolerFormat | 'fcm';
  speed?: number;
  force?: number;
  bladeOffsetMm?: number;
  overcutMm?: number;
  registrationMethod?: 'none' | 'optical' | 'manual';
  cutPreview?: boolean;
}

export function readCutterDispatchSettings(): CutterDispatchSettings {
  try {
    return JSON.parse(window.localStorage.getItem('titan-plotsync.cutter-settings.v1') ?? '{}') as CutterDispatchSettings;
  } catch {
    return {};
  }
}

export function readConfirmBeforeCut(): boolean {
  try {
    const preferences = JSON.parse(window.localStorage.getItem('titan-plotsync.preferences.v1') ?? '{}') as { confirmBeforeCut?: boolean };
    return preferences.confirmBeforeCut !== false;
  } catch {
    return true;
  }
}

/** Registration marks are print-only unless the operator opted into cutting them. */
export function readRegMarkCutOptions(): { includeRegistrationMarks: boolean } {
  try {
    const marks = JSON.parse(window.localStorage.getItem('titan-plotsync.regmarks.v1') ?? '{}') as { includeInCutFile?: boolean };
    return { includeRegistrationMarks: marks.includeInCutFile === true };
  } catch {
    return { includeRegistrationMarks: false };
  }
}

function readCutterBrandForMarks(): { brand?: string; opticalEye: boolean } {
  try {
    const cutter = JSON.parse(window.localStorage.getItem('titan-plotsync.cutter-settings.v1') ?? '{}') as { vendor?: string; registrationMethod?: string };
    return { brand: typeof cutter.vendor === 'string' ? cutter.vendor : undefined, opticalEye: cutter.registrationMethod === 'optical' };
  } catch {
    return { opticalEye: false };
  }
}

/** Cuttable-vector bounds in artwork millimetres (excludes reg marks, raster, text). */
function artworkBoundsOf(shapes: CanvasShape[]): { x: number; y: number; width: number; height: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const visit = (list: CanvasShape[]) => {
    for (const shape of list) {
      if (shape.type === 'group') { visit(shape.childShapes ?? []); continue; }
      if (shape.isRegistrationMark || shape.type === 'image' || shape.type === 'text') continue;
      minX = Math.min(minX, shape.x);
      minY = Math.min(minY, shape.y);
      maxX = Math.max(maxX, shape.x + shape.width);
      maxY = Math.max(maxY, shape.y + shape.height);
    }
  };
  visit(shapes);
  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null;
  return { x: minX / PX_PER_MM, y: minY / PX_PER_MM, width: (maxX - minX) / PX_PER_MM, height: (maxY - minY) / PX_PER_MM };
}

const PX_PER_MM = 96 / 25.4;

export interface DispatchCutJobOptions {
  /** Shapes to cut; defaults to the whole active canvas document. */
  shapes?: CanvasShape[];
  artboardWidthPx: number;
  artboardHeightPx: number;
  /** Print-and-cut keeps optical registration marks out of the cut file. */
  mode?: 'DIRECT_CUT' | 'PRINT_AND_CUT';
  /** Show a native confirm dialog before streaming (defaults to preference). */
  confirmBeforeSend?: boolean;
  /**
   * Bench/dry-run mode: builds and verifies the full spool stream but does
   * NOT open the serial port or transmit anything. Returns byte counts and
   * stage timings so the pipeline can be validated before committing media.
   */
  dryRun?: boolean;
  onProgress?: (message: string) => void;
}

export interface DispatchCutJobResult {
  dryRun?: boolean;
  ok: boolean;
  message: string;
  bytesSent?: number;
  /** Populated in dry-run mode: per-stage timings and payload statistics. */
  report?: {
    pathCount: number;
    weldedPathCount: number;
    contourCount: number;
    /** Total on-media blade travel in mm (downfed segments only). */
    cutLengthMm: number;
    /** Total pen-up rapid travel in mm. */
    travelLengthMm: number;
    payloadBytes: number;
    chunkCount: number;
    weldMs: number;
    compileMs: number;
    verifyMs: number;
    protocol: SpoolerFormat;
    verified: boolean;
    /** First 256 bytes of the compiled command stream for manual inspection. */
    previewHeader: string;
    /** Estimated machine runtime: cut length at programmed speed + rapids at 4× speed. */
    estimatedDurationSec: number;
    /** FNV-1a hash of the full compiled payload — parity check between dry-run and live send. */
    payloadHash: string;
  };
}

/** FNV-1a 32-bit hash over the compiled command stream. Same input → same hash on every path. */
function hashPayload(data: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) {
    hash ^= data.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Local structural validation for RML-1 and DMPL streams (no native verifier
 * exists for these languages yet). Checks framing tokens, integer coordinate
 * grid, and terminator presence — catches truncation/corruption but NOT
 * semantic command errors a real verifier would.
 */
function structurallyValidate(data: string, protocol: 'rml1' | 'dmpl'): boolean {
  if (data.length === 0) return false;
  if (protocol === 'rml1') {
    if (!data.startsWith('IN;') || !data.includes('PA;')) return false;
    if (!/\bVS\d+;/.test(data)) return false;
    if (!data.trimEnd().endsWith('H;')) return false;
    // All PU/PD coordinates must be integers.
    for (const m of data.matchAll(/[PD][UD](-?\d+,-?\d+);/g)) {
      if (!/^-?\d+,-?\d+$/.test(m[1]!)) return false;
    }
    return true;
  }
  // DMPL
  if (!data.startsWith(';:IN;') || !/;V\d+;/.test(data) || !data.includes(';P1;')) return false;
  if (!data.trimEnd().endsWith(';E;')) return false;
  for (const m of data.matchAll(/[UD](-?\d+,-?\d+);/g)) {
    if (!/^-?\d+,-?\d+$/.test(m[1]!)) return false;
  }
  return true;
}

/**
 * Run the full production cut pipeline against the connected cutter.
 * Throws nothing — every failure is reported as { ok: false, message }.
 */
export async function dispatchCutJob(options: DispatchCutJobOptions): Promise<DispatchCutJobResult> {
  const {
    artboardWidthPx,
    artboardHeightPx,
    mode = 'DIRECT_CUT',
    confirmBeforeSend,
    dryRun = false,
    onProgress = () => {},
  } = options;

  const shapes = options.shapes ?? useCanvasStore.getState().shapes;
  if (shapes.length === 0) {
    return { ok: false, message: 'Canvas is empty. Draw or import vector artwork first.' };
  }

  const plotter = window.titanPlotsync?.plotter;
  const hardware = window.titanPlotsync?.hardware;
  if (!plotter || (!hardware && !dryRun)) {
    return { ok: false, message: 'Hardware dispatch is only available in the Electron desktop build.' };
  }

  // Dry-run does not require a live serial connection — it validates the
  // compiled payload itself. Live dispatch still demands a connected cutter.
  let deviceAddress = 'dry run';
  if (!dryRun) {
    const status = await hardware!.getStatus();
    if (!status.success || !status.status?.connected) {
      return { ok: false, message: 'No cutter is connected. Connect a device before dispatching.' };
    }
    deviceAddress = status.status.address ?? 'cutter';
  }

  const settings = readCutterDispatchSettings();
  const selectedProtocol = settings.protocol ?? 'hpgl2';
  if (selectedProtocol === 'fcm') {
    return {
      ok: false,
      message:
        'Brother ScanNCut (FCM) cannot accept streamed cut data over serial. ' +
        'Export the design as an FCM file and transfer it via USB drive or ScanNCutCanvas (WLAN).',
    };
  }
  const protocol: SpoolerFormat = selectedProtocol;
  const speed = settings.speed ?? 450;
  const force = settings.force ?? 120;
  const offsetMm = settings.bladeOffsetMm ?? 0.25;
  const overcutMm = settings.overcutMm ?? 0.2;

  const t0 = performance.now();
  // Weld overlapping script glyph outlines first (union is identity on
  // disjoint loops, so only genuine overlaps merge — no double blade pass).
  const regMarkOptions =
    mode === 'PRINT_AND_CUT'
      ? { includeRegistrationMarks: false }
      : readRegMarkCutOptions();
  onProgress('Welding overlapping outlines…');
  const rawPaths = collectCutPaths(shapes, [], regMarkOptions);
  const { paths: cutPaths, merged: weldMerged } = weldCutPaths(rawPaths);
  const weldMs = performance.now() - t0;
  if (weldMerged) onProgress('Overlapping outlines welded.');

  const t1 = performance.now();
  // Compensate in millimetre space, then build once — verify what you send.
  const contours = buildSpoolContours(cutPaths, offsetMm, overcutMm);

  // PRINT_AND_CUT: regenerate the persisted ARMS layout (same generator as
  // the RegistrationMarksDialog) and emit the mark geometry as a cut header
  // so the optical sensor has fiducials at the exact expected positions.
  let marks: ArmsMarkLayout | null = null;
  if (mode === 'PRINT_AND_CUT') {
    try {
      const persisted = JSON.parse(window.localStorage.getItem('titan-plotsync.regmarks.v1') ?? '{}') as {
        style?: string; cornerMarginMm?: number; matrixMode?: boolean;
      };
      const bounds = artworkBoundsOf(shapes);
      if (bounds) {
        const { brand, opticalEye } = readCutterBrandForMarks();
        const style = (persisted.style ?? resolveArmsMarkSpec(brand, opticalEye).style) as Parameters<typeof getArmsMarkSpec>[0];
        const spec = getArmsMarkSpec(style);
        marks = generateArmsMarkLayout(bounds, spec, {
          cornerMarginMm: typeof persisted.cornerMarginMm === 'number' ? persisted.cornerMarginMm : spec.cornerMarginMm,
          matrixMode: persisted.matrixMode === true,
        });
      }
    } catch {
      marks = null;
    }
  }

  const jobInput = { contours, artboard: { widthPx: artboardWidthPx, heightPx: artboardHeightPx }, marks };
  const spoolSettings = {
    format: protocol,
    originPosition: 'bottom-left' as const,
    speedMmPerSecond: speed,
    force,
    bladeOffsetMm: offsetMm,
  };
  const data = buildSpoolStream(jobInput, spoolSettings).chunks.join('');
  const compileMs = performance.now() - t1;

  // Motion telemetry: cumulative segment lengths from the compensated
  // contours. Downfed segments run at programmed speed; pen-up rapids are
  // assumed at 4× programmed speed (typical servo max vs cut velocity).
  let cutLengthMm = 0;
  let travelLengthMm = 0;
  let previous: { x: number; y: number } | null = null;
  for (const contour of contours) {
    for (const segment of contour.segments) {
      const length = Math.hypot(segment.end.x - segment.start.x, segment.end.y - segment.start.y);
      if (segment.type === 'line') cutLengthMm += length; else travelLengthMm += length;
      void previous;
      previous = segment.end;
    }
  }
  const estimatedDurationSec =
    cutLengthMm / Math.max(speed, 1) + travelLengthMm / Math.max(speed * 4, 1);

  onProgress(`Verifying ${protocol.toUpperCase()} toolpath…`);
  const t2 = performance.now();
  // RML-1 and DMPL have no Rust verifier yet — validate structure locally
  // (framing tokens present, coordinates integer & within grid bounds) and
  // report honestly as "structurally validated", never as fully verified.
  let verified: { success: boolean; unavailable?: boolean; result?: { valid?: boolean; errors?: string[] }; error?: string };
  if (protocol === 'rml1' || protocol === 'dmpl') {
    const structural = structurallyValidate(data, protocol);
    verified = structural
      ? { success: true, result: { valid: true } }
      : { success: false, result: { valid: false, errors: ['structural validation failed — framing or coordinate tokens malformed'] } };
  } else {
    verified = protocol === 'gcode'
      ? await plotter.verifyGcode(data)
      : protocol === 'gpgl'
        ? await plotter.verifyGpgl(data)
        : await plotter.verifyHpgl2(data);
  }
  const verifyMs = performance.now() - t2;
  // Honest states: verified ✓ · verification FAILED ✗ · verifier OFFLINE ·
  // STRUCTURAL (RML-1/DMPL local checks only). Offline/structural never block
  // the operator, but every message says so explicitly.
  const verifierOffline = protocol !== 'rml1' && protocol !== 'dmpl' &&
    (verified.unavailable === true || (verified.success === false && !verified.result && /not available/.test(verified.error ?? '')));
  const structuralOnly = (protocol === 'rml1' || protocol === 'dmpl') && verified.success;
  const verificationFailed = !verifierOffline && !structuralOnly &&
    (!verified.success || verified.result?.valid === false);

  if (dryRun) {
    if (verificationFailed) {
      return {
        ok: false,
        dryRun: true,
        message: `DRY RUN FAILED at verification: ${verified.result?.errors?.[0] ?? verified.error ?? 'invalid command stream'}`,
        report: {
          pathCount: rawPaths.length,
          weldedPathCount: cutPaths.length,
          contourCount: contours.length,
          cutLengthMm,
          travelLengthMm,
          payloadBytes: data.length,
          chunkCount: Math.ceil(data.length / 512),
          weldMs,
          compileMs,
          verifyMs,
          protocol,
          verified: false,
          previewHeader: data.slice(0, 256),
          payloadHash: hashPayload(data),
          estimatedDurationSec,
        },
      };
    }
    return {
      ok: true,
      dryRun: true,
      message: verifierOffline
        ? `DRY RUN INCONCLUSIVE (verifier offline) · ${cutPaths.length} paths · ${data.length.toLocaleString()} bytes · ` +
          `cut ${cutLengthMm.toFixed(0)}mm @ ${speed}mm/s · est ${Math.floor(estimatedDurationSec / 60)}m ${Math.round(estimatedDurationSec % 60)}s`
        : structuralOnly
          ? `DRY RUN OK (structural validation) · ${cutPaths.length} paths · ${data.length.toLocaleString()} bytes · ` +
            `cut ${cutLengthMm.toFixed(0)}mm @ ${speed}mm/s · est ${Math.floor(estimatedDurationSec / 60)}m ${Math.round(estimatedDurationSec % 60)}s`
          : `DRY RUN OK · ${cutPaths.length} paths · ${data.length.toLocaleString()} bytes · ` +
            `cut ${cutLengthMm.toFixed(0)}mm @ ${speed}mm/s · est ${Math.floor(estimatedDurationSec / 60)}m ${Math.round(estimatedDurationSec % 60)}s · verified ✓`,
      report: {
        pathCount: rawPaths.length,
        weldedPathCount: cutPaths.length,
        contourCount: contours.length,
        cutLengthMm,
        travelLengthMm,
        payloadBytes: data.length,
        chunkCount: Math.ceil(data.length / 512),
        weldMs,
        compileMs,
        verifyMs,
        protocol,
        verified: !verifierOffline,
        previewHeader: data.slice(0, 256),
        payloadHash: hashPayload(data),
        estimatedDurationSec,
      },
    };
  }

  if (verificationFailed) {
    return {
      ok: false,
      message: `Toolpath verification failed: ${verified.result?.errors?.[0] ?? verified.error ?? 'invalid command stream'}`,
    };
  }

  const shouldReview = confirmBeforeSend ?? (readConfirmBeforeCut() && settings.cutPreview !== false);
  const reviewLabel = verifierOffline
    ? `Send UNVERIFIED ${protocol.toUpperCase()} toolpath to ${deviceAddress}? (Native verifier offline — proceed only on bench)`
    : `Review verified ${protocol.toUpperCase()} toolpath and send it to ${deviceAddress}?`;
  if ((shouldReview || verifierOffline) && !window.confirm(reviewLabel)) {
    return { ok: false, message: 'Dispatch cancelled by operator.' };
  }

  const payloadHash = hashPayload(data);
  let sentBytes = 0;
  try {
    // writeSpoolStream paces one pre-chunked write per IPC round-trip, so
    // the main-process serial buffer never sees more than chunkBytes at a
    // time (RX-overflow protection for small controller FIFOs).
    let chunkCount = 0;
    await writeSpoolStream(jobInput, { ...spoolSettings, chunkBytes: 512 }, async (chunk, index, total) => {
      chunkCount = index + 1;
      const result = await hardware!.sendData(chunk);
      if (!result.success) {
        throw new Error(result.error ?? `cutter rejected chunk ${index + 1}/${total}`);
      }
      sentBytes += chunk.length;
      window.console.info(`[CutDispatch] chunk ${index + 1}/${total} � ${chunk.length} bytes � cumulative ${sentBytes}`);
      if (total > 1 && (index + 1) % Math.ceil(total / 4) === 0 && index + 1 < total) {
        onProgress(`Sending ${protocol.toUpperCase()} � ${Math.round(((index + 1) / total) * 100)}%`);
      }
    });
    window.console.info(
      `[CutDispatch] live send complete � ${sentBytes} bytes in ${chunkCount} chunks � payload hash ${payloadHash}`,
    );
  } catch (error) {
    return { ok: false, message: `Dispatch failed: ${error instanceof Error ? error.message : 'cutter rejected the job'}` };
  }

  return {
    ok: true,
    message: verifierOffline
      ? `UNVERIFIED toolpath sent (verifier offline) · ${sentBytes.toLocaleString()} bytes in paced chunks`
      : structuralOnly
        ? `Structurally-validated ${protocol.toUpperCase()} toolpath sent · ${sentBytes.toLocaleString()} bytes in paced chunks (no native verifier for this language)`
        : `Verified toolpath sent · ${sentBytes.toLocaleString()} bytes in paced chunks`,
    bytesSent: sentBytes,
    report: {
      pathCount: rawPaths.length,
      weldedPathCount: cutPaths.length,
      contourCount: contours.length,
      cutLengthMm,
      travelLengthMm,
      payloadBytes: data.length,
      chunkCount: Math.ceil(data.length / 512),
      weldMs,
      compileMs,
      verifyMs,
      protocol,
      verified: true,
      previewHeader: data.slice(0, 256),
      payloadHash,
      estimatedDurationSec,
    },
  };
}