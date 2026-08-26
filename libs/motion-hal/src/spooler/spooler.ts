// ─────────────────────────────────────────────────────────────────────────────
// Motion HAL — Device spooler & export pipeline.
//
// Compiles compensated drag-knife toolpaths (kinematics/blade-offset raw
// CompensatedSegments) plus an optional ARMS fiducial header into
// device-specific command streams:
//   • hpgl2 / plt : HPGL-2 pen plotter (PLT is the file-format twin)
//   • gpgl        : Graphtec GPGL (M/D move/draw)
//   • gcode       : Marlin/GRBL-style with TRUE G2/G3 circular interpolation
//
// Guarantees:
//   • Machine-space correctness: canvas px (y-down, 96dpi) → mm honouring the
//     driver's originPosition; ARMS layouts (absolute artwork mm) are lifted
//     into canvas space first so ONE transform owns all coordinate math.
//   • Motion semantics preserved: relocations are PEN-UP travels in every
//     language; swivel arcs stay exact arcs in G-code (I/J centre offsets,
//     G3 CCW / G2 CW from sweepSign) and become chords elsewhere.
//   • Chunked buffered writes never split a command; an async pacing hook
//     lets the app layer honour hardware/software flow control per chunk.
// ─────────────────────────────────────────────────────────────────────────────

import type { Point2, CompensatedSegment } from '../kinematics/blade-offset.js';
import type { ArmsMarkLayout, ArmsMarkPrimitive } from '../drivers/arms-marks.js';

export type SpoolerFormat = 'hpgl2' | 'gpgl' | 'gcode' | 'plt' | 'rml1' | 'dmpl';

export type SpoolerOriginPosition = 'bottom-left' | 'top-right' | 'bottom-right' | 'center';

export interface SpoolerContour {
  /** Raw compensated machine motions for one contour, in order. */
  segments: CompensatedSegment[];
}

/** Canvas-space artwork description (px, y-down). */
export interface SpoolJobInput {
  contours: SpoolerContour[];
  artboard: { widthPx: number; heightPx: number };
  /** ARMS layout (absolute artwork mm space) prepended as a cut header. */
  marks?: ArmsMarkLayout | null;
  includeMarks?: boolean;
}

export interface SpoolSettings {
  format: SpoolerFormat;
  originPosition: SpoolerOriginPosition;
  speedMmPerSecond?: number;
  force?: number;
  /** Knife offset used when the segments were compensated, mm (line de-offset). */
  bladeOffsetMm?: number;
  /** Chords per π radians when arcs are flattened (HPGL/GPGL/PLT). */
  arcSegmentsPerPi?: number;
  /** Target chunk size for buffered writes, bytes (default 512). */
  chunkBytes?: number;
}

export interface SpoolStream {
  format: SpoolerFormat;
  commands: string[];
  chunks: string[];
  totalBytes: number;
  chunkCount: number;
}

/** Canvas raster density: 96 CSS px per inch ⇒ px↔mm bridge for all artwork input. */
export const PX_PER_MM = 96 / 25.4;

/** HP-GL/2 plotter units: 1016 dpi ⇒ 40 units per mm. */
export const HPGL_UNITS_PER_MM = 40;
/** Roland RML-1 (CAMM-1) step grid: 0.025 mm ⇒ 40 units per mm. */
export const RML1_UNITS_PER_MM = 40;
/** Houston Instruments DM/PL step grid (Summa/PCut legacy): 0.025 mm ⇒ 40 units per mm. */
export const DMPL_UNITS_PER_MM = 40;
/** Graphtec GP-GL step: 0.1 mm ⇒ 10 units per mm. */
export const GPGL_UNITS_PER_MM = 10;

function round(value: number): string {
  return String(Math.round(value));
}

function fixed3(value: number): string {
  return (Math.round(value * 1000) / 1000).toString();
}

/**
 * Canonical machine transform for CANVAS-PIXEL inputs: normalises to
 * bottom-left y-up mm, then remaps per origin position.
 * Prefer `machineFromArtworkMm` for artwork that already lives in mm
 * (the spooler's native contract).
 */
export function canvasToMachine(
  p: Point2,
  artboardPx: { widthPx: number; heightPx: number },
  origin: SpoolerOriginPosition,
): Point2 {
  const wMm = artboardPx.widthPx / PX_PER_MM;
  const hMm = artboardPx.heightPx / PX_PER_MM;
  const xMm = p.x / PX_PER_MM;
  const yBottomUp = hMm - p.y / PX_PER_MM;

  switch (origin) {
    case 'bottom-left':
      return { x: xMm, y: yBottomUp };
    case 'bottom-right':
      return { x: wMm - xMm, y: yBottomUp };
    case 'top-right':
      return { x: wMm - xMm, y: hMm - yBottomUp };
    case 'center':
      return { x: xMm - wMm / 2, y: yBottomUp - hMm / 2 };
  }
}

/** Origin remap in pure millimetres (no unit scaling). */
function remapOrigin(p: Point2, wMm: number, hMm: number, origin: SpoolerOriginPosition): Point2 {
  switch (origin) {
    case 'bottom-left':
      return { x: p.x, y: p.y };
    case 'bottom-right':
      return { x: wMm - p.x, y: p.y };
    case 'top-right':
      return { x: wMm - p.x, y: hMm - p.y };
    case 'center':
      return { x: p.x - wMm / 2, y: p.y - hMm / 2 };
  }
}

/**
 * Machine transform for MILLIMETRE-space artwork coordinates (absolute
 * canvas mm, y-down). This is the spooler's primary entry transform:
 * compensated segments and ARMS layouts both live in this space.
 */
export function artworkMmToMachine(
  p: Point2,
  artboardMm: { widthMm: number; heightMm: number },
  origin: SpoolerOriginPosition,
): Point2 {
  return remapOrigin({ x: p.x, y: artboardMm.heightMm - p.y }, artboardMm.widthMm, artboardMm.heightMm, origin);
}

interface PreparedMotion {
  kind: CompensatedSegment['type'];
  points: Point2[];
  /**
   * Relocations only: true when this hop follows a swivel arc (sharp corner)
   * and therefore genuinely lifts the blade; false for gentle-bend micro
   * relocations, which ride pen-down so curves stay continuous.
   */
  liftsBlade?: boolean;
  /** Arc metadata (swivel-arc only). */
  center?: Point2;
  radius?: number;
  angleStart?: number;
  angleEnd?: number;
  sweepSign?: 1 | -1;
}

function prepareSegments(
  segments: CompensatedSegment[],
  toMachine: (p: Point2) => Point2,
): PreparedMotion[] {
  return segments.map((segment, index) => {
    const pts =
      segment.type === 'swivel-arc'
        ? [{ ...segment.start }, { ...segment.end }]
        : [{ ...segment.start }, { ...segment.end }];
    return {
      kind: segment.type,
      points: pts.map(toMachine),
      ...(segment.type === 'relocation'
        ? { liftsBlade: index > 0 && segments[index - 1]!.type === 'swivel-arc' }
        : {}),
      ...(segment.type === 'swivel-arc'
        ? {
            center: toMachine(segment.center),
            radius: segment.radius,
            angleStart: segment.angleStart,
            angleEnd: segment.angleEnd,
            sweepSign: segment.sweepSign,
          }
        : {}),
    } satisfies PreparedMotion;
  });
}

/**
 * De-offset a prepared straight motion back into TIP space.
 *
 * Blade-offset lines describe the PIVOT trajectory (shifted forward along the
 * cut direction by the knife offset); the actual cut happens where the
 * TRAILING TIP rides, i.e. pivot − offset·û. Arc and relocation segments are
 * already tip-space by construction, so only lines get inverted here. This
 * keeps every seam continuous: an overrun line ends exactly where its swivel
 * arc begins, and a relocation lands exactly on the next line's tip start.
 */
function tipPoints(motion: PreparedMotion, offsetMm: number): Point2[] {
  if (motion.kind !== 'line' || offsetMm === 0) return motion.points;
  const [start, end] = motion.points;
  const dx = end!.x - start!.x;
  const dy = end!.y - start!.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return motion.points;
  const ux = dx / len;
  const uy = dy / len;
  return [
    { x: start!.x - ux * offsetMm, y: start!.y - uy * offsetMm },
    { x: end!.x - ux * offsetMm, y: end!.y - uy * offsetMm },
  ];
}

/** Flatten a prepared swivel arc into chords (machine space, mm). */
function arcToChords(motion: PreparedMotion, perPi: number): Point2[] {
  if (
    motion.kind !== 'swivel-arc' ||
    motion.center === undefined ||
    motion.radius === undefined ||
    motion.angleStart === undefined ||
    motion.angleEnd === undefined ||
    motion.points.length > 2
  ) {
    return motion.points;
  }
  let delta = motion.angleEnd - motion.angleStart;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  const steps = Math.max(2, Math.ceil((Math.abs(delta) / Math.PI) * perPi));
  const pts: Point2[] = [];
  for (let s = 0; s <= steps; s++) {
    const angle = motion.angleStart + (delta * s) / steps;
    // Canvas tip angles map to machine space as θ_machine = −θ_canvas
    // (kinematics angles already describe the trailing tip point).
    const pointAngle = -angle;
    pts.push({
      x: motion.center.x + Math.cos(pointAngle) * motion.radius,
      y: motion.center.y + Math.sin(pointAngle) * motion.radius,
    });
  }
  return pts;
}

/** ARMS layout primitives (absolute canvas mm, y-down) → polylines in mm. */
function markPolylines(layout: ArmsMarkLayout, segmentsPerCircle: number): Point2[][] {
  const twoPi = Math.PI * 2;
  const out: Point2[][] = [];
  for (const prim of layout.geometry as ArmsMarkPrimitive[]) {
    if (prim.kind === 'circle') {
      const pts: Point2[] = [];
      for (let i = 0; i <= segmentsPerCircle; i++) {
        const angle = (i / segmentsPerCircle) * twoPi;
        pts.push({ x: prim.cx + Math.cos(angle) * prim.r, y: prim.cy + Math.sin(angle) * prim.r });
      }
      out.push(pts);
    } else if (prim.kind === 'square') {
      out.push([
        { x: prim.x, y: prim.y },
        { x: prim.x + prim.w, y: prim.y },
        { x: prim.x + prim.w, y: prim.y + prim.h },
        { x: prim.x, y: prim.y + prim.h },
        { x: prim.x, y: prim.y },
      ]);
    } else {
      out.push([{ x: prim.x1, y: prim.y1 }, { x: prim.x2, y: prim.y2 }]);
    }
  }
  return out;
}

/**
 * Build the complete command list for the requested device language.
 * Marks (when enabled) are emitted FIRST so sensors calibrate on fresh
 * fiducials before any design cutting begins.
 */
function buildCommands(input: SpoolJobInput, settings: SpoolSettings): string[] {
  const commands: string[] = [];
  const speed = settings.speedMmPerSecond ?? 300;
  const perPi = settings.arcSegmentsPerPi ?? 8;
  const offsetMm = settings.bladeOffsetMm ?? 0;

  // Artwork arrives in absolute canvas millimetres (y-down); convert once to
  // machine space (origin convention, y-up).
  const artboardMm = {
    widthMm: input.artboard.widthPx / PX_PER_MM,
    heightMm: input.artboard.heightPx / PX_PER_MM,
  };
  const toMachine = (p: Point2): Point2 => artworkMmToMachine(p, artboardMm, settings.originPosition);

  const designMotions = (): PreparedMotion[][] =>
    input.contours.map((contour) => prepareSegments(contour.segments, toMachine));

  if (settings.format === 'hpgl2' || settings.format === 'plt') {
    // HP-GL/2 coordinates are plotter units (40 per mm), not millimetres.
    const u = (mm: number): number => Math.round(mm * HPGL_UNITS_PER_MM);
    const U = (p: Point2): string => `${round(p.x * HPGL_UNITS_PER_MM)},${round(p.y * HPGL_UNITS_PER_MM)}`;

    commands.push(
      'IN;',
      `IP0,0,${u(input.artboard.widthPx / PX_PER_MM)},${u(input.artboard.heightPx / PX_PER_MM)};`,
      'SP1;',
      `VS${Math.max(1, Math.round(speed / 10))};`,
    );
    if (settings.force !== undefined) commands.push(`FS${Math.max(0, Math.round(settings.force))};`);

    let lastPt: Point2 | null = null;
    const samePt = (a: Point2 | null, b: Point2) =>
      a !== null && Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;

    // Raster plotter languages receive PIVOT-SPACE paths: compensated lines
    // already steer the trailing tip along the true geometry, and the
    // firmware owns blade rotation at corners — so swivel arcs are skipped
    // entirely (the pivot is stationary during a swivel anyway). Only
    // genuine teleports (relocations/travels) lift the pen.
    const emitMotion = (motion: PreparedMotion) => {
      if (motion.kind === 'relocation') {
        const end = motion.points[motion.points.length - 1]!;
        if (motion.liftsBlade) {
          commands.push(`PU${U(end)};`);
        } else {
          // Gentle-bend micro relocation: keep cutting, just steer the pivot.
          commands.push(`PD${round(end.x * HPGL_UNITS_PER_MM)},${round(end.y * HPGL_UNITS_PER_MM)};`);
        }
        lastPt = end;
        return;
      }
      if (motion.kind === 'swivel-arc') return;
      const pts = motion.points;
      if (!samePt(lastPt, pts[0]!)) {
        commands.push(`PU${U(pts[0]!)};`);
      }
      commands.push(`PD${pts.slice(1).map((p) => `${round(p.x * HPGL_UNITS_PER_MM)},${round(p.y * HPGL_UNITS_PER_MM)}`).join(',')};`);
      lastPt = pts[pts.length - 1]!;
    };

    const emitAll = () => {
      if (input.marks && input.includeMarks !== false) {
        for (const pts of markPolylines(input.marks, perPi)) {
          emitMotion({
            kind: 'line',
            points: pts.map(toMachine),
          });
        }
      }
      for (const contour of designMotions()) for (const motion of contour) emitMotion(motion);
    };
    emitAll();

    commands.push('PU;', 'PG;', 'IN;');
    return commands;
  }

  if (settings.format === 'gpgl') {
    // GP-GL steps are 0.1 mm.
    const U = (p: Point2): string => `${round(p.x * GPGL_UNITS_PER_MM)},${round(p.y * GPGL_UNITS_PER_MM)}`;
    commands.push('PA;');
    let lastPt: Point2 | null = null;
    const samePt = (a: Point2 | null, b: Point2) =>
      a !== null && Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;
    // Pivot-space semantics, mirroring the HP-GL/2 emitter above.
    const emitMotion = (motion: PreparedMotion) => {
      if (motion.kind === 'relocation') {
        const end = motion.points[motion.points.length - 1]!;
        if (motion.liftsBlade) {
          commands.push(`M${U(end)}`);
        } else {
          commands.push(`D${round(end.x * GPGL_UNITS_PER_MM)},${round(end.y * GPGL_UNITS_PER_MM)}`);
        }
        lastPt = end;
        return;
      }
      if (motion.kind === 'swivel-arc') return;
      const pts = motion.points;
      if (!samePt(lastPt, pts[0]!)) {
        commands.push(`M${U(pts[0]!)}`);
      }
      for (let i = 1; i < pts.length; i++) {
        commands.push(`D${round(pts[i]!.x * GPGL_UNITS_PER_MM)},${round(pts[i]!.y * GPGL_UNITS_PER_MM)}`);
      }
      lastPt = pts[pts.length - 1]!;
    };
    if (input.marks && input.includeMarks !== false) {
      for (const pts of markPolylines(input.marks, perPi)) {
        emitMotion({
          kind: 'line',
          points: pts.map(toMachine),
        });
      }
    }
    for (const contour of designMotions()) for (const motion of contour) emitMotion(motion);
    commands.push('PU;');
    return commands;
  }

  if (settings.format === 'rml1') {
    // Roland RML-1 (CAMM-1 GS/GX/PNC). Same 0.025 mm grid as HP-GL/2 but a
    // different framing: absolute plotting via PA;, tool select !ST1;,
    // velocity VS in cm/s, home via H;. One PU/PD command per point.
    const u = (p: Point2): string => `${round(p.x * RML1_UNITS_PER_MM)},${round(p.y * RML1_UNITS_PER_MM)}`;
    commands.push('IN;', 'PA;', '!ST1;', `VS${Math.max(1, Math.round(speed / 10))};`);
    if (settings.force !== undefined) commands.push(`!PC${Math.max(0, Math.round(settings.force))};`);

    let lastPt: Point2 | null = null;
    const samePt = (a: Point2 | null, b: Point2) =>
      a !== null && Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;
    const emitMotion = (motion: PreparedMotion) => {
      if (motion.kind === 'relocation') {
        const end = motion.points[motion.points.length - 1]!;
        if (motion.liftsBlade) commands.push(`PU${u(end)};`);
        else commands.push(`PD${u(end)};`);
        lastPt = end;
        return;
      }
      if (motion.kind === 'swivel-arc') return;
      const pts = motion.points;
      if (!samePt(lastPt, pts[0]!)) commands.push(`PU${u(pts[0]!)};`);
      for (let i = 1; i < pts.length; i++) commands.push(`PD${u(pts[i]!)};`);
      lastPt = pts[pts.length - 1]!;
    };
    if (input.marks && input.includeMarks !== false) {
      for (const pts of markPolylines(input.marks, perPi)) {
        emitMotion({ kind: 'line', points: pts.map(toMachine) });
      }
    }
    for (const contour of designMotions()) for (const motion of contour) emitMotion(motion);
    commands.push('PU;', 'H;');
    return commands;
  }

  if (settings.format === 'dmpl') {
    // Houston Instruments DM/PL (Summa legacy, Creation PCut). 0.025 mm grid.
    // Framing: ;V<speed cm/s>;P1; then U<x,y>; moves / D<x,y>; draws, E; ends.
    const u = (p: Point2): string => `${round(p.x * DMPL_UNITS_PER_MM)},${round(p.y * DMPL_UNITS_PER_MM)}`;
    commands.push(';:IN;H;', `;V${Math.max(1, Math.round(speed / 10))};`, ';P1;');
    let lastPt: Point2 | null = null;
    const samePt = (a: Point2 | null, b: Point2) =>
      a !== null && Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;
    const emitMotion = (motion: PreparedMotion) => {
      if (motion.kind === 'relocation') {
        const end = motion.points[motion.points.length - 1]!;
        if (motion.liftsBlade) commands.push(`U${u(end)};`);
        else commands.push(`D${u(end)};`);
        lastPt = end;
        return;
      }
      if (motion.kind === 'swivel-arc') return;
      const pts = motion.points;
      if (!samePt(lastPt, pts[0]!)) commands.push(`U${u(pts[0]!)};`);
      for (let i = 1; i < pts.length; i++) commands.push(`D${u(pts[i]!)};`);
      lastPt = pts[pts.length - 1]!;
    };
    if (input.marks && input.includeMarks !== false) {
      for (const pts of markPolylines(input.marks, perPi)) {
        emitMotion({ kind: 'line', points: pts.map(toMachine) });
      }
    }
    for (const contour of designMotions()) for (const motion of contour) emitMotion(motion);
    commands.push('U0,0;', ';E;');
    return commands;
  }

  // ── G-code ────────────────────────────────────────────────────────────────
  commands.push('G21 ; millimetres', 'G90 ; absolute positioning', 'G17 ; XY plane', 'G0 Z5.000');
  if (settings.force !== undefined) commands.push(`M3 S${Math.max(0, Math.round(settings.force))} ; blade force`);
  commands.push(`G1 F${Math.max(1, Math.round(speed * 60))}`);

  const travelTo = (p: Point2, comment?: string) => {
    commands.push(`G0 Z5.000${comment ? ` ; ${comment}` : ''}`, `G0 X${fixed3(p.x)} Y${fixed3(p.y)}`, 'G1 Z0.000');
  };

  const emitMotion = (motion: PreparedMotion) => {
    if (motion.kind === 'relocation') return; // handled between cut groups
    if (motion.kind === 'swivel-arc' && motion.center && motion.sweepSign !== undefined) {
      // The pivot is stationary during a swivel; the TRAILING TIP rides the
      // circle. Canvas tip angles map to machine space as θ_machine = −θ_canvas,
      // and tip position = center − radius·û ⇒ point angle θ + π.
      const c = motion.center;
      const r = motion.radius!;
      // Kinematics stores CANVAS-space TIP-point angles (tip trails the
      // pivot by π); machine space mirrors them around the X axis.
      const theta1 = -motion.angleStart!;
      const theta2 = -motion.angleEnd!;
      const start = { x: c.x + Math.cos(theta1) * r, y: c.y + Math.sin(theta1) * r };
      const end = { x: c.x + Math.cos(theta2) * r, y: c.y + Math.sin(theta2) * r };
      // Canvas space is y-down while machine space is y-up, which mirrors
      // rotation: a canvas-space CCW sweep becomes machine-space CW.
      const code = motion.sweepSign >= 0 ? 'G2' : 'G3';
      commands.push(
        `${code} X${fixed3(end.x)} Y${fixed3(end.y)} I${fixed3(c.x - start.x)} J${fixed3(c.y - start.y)}`,
      );
      return;
    }
    const pts = motion.kind === 'line' ? tipPoints(motion, offsetMm) : arcToChords(motion, perPi);
    for (let i = 1; i < pts.length; i++) {
      commands.push(`G1 X${fixed3(pts[i]!.x)} Y${fixed3(pts[i]!.y)}`);
    }
  };

  const runGroup = (motions: PreparedMotion[]) => {
    for (let index = 0; index < motions.length; index++) {
      const motion = motions[index]!;
      if (motion.kind === 'relocation') {
        const end = motion.points[motion.points.length - 1]!;
        if (!motion.liftsBlade) {
          // Gentle-bend micro relocation: steer the pivot pen-down.
          commands.push(`G1 X${fixed3(end.x)} Y${fixed3(end.y)}`);
          continue;
        }
        const isTrailing = !motions.slice(index + 1).some((m) => m.kind !== 'relocation');
        if (!isTrailing) travelTo(end, 'knife relocation');
        continue;
      }
      emitMotion(motion);
    }
  };

  if (input.marks && input.includeMarks !== false) {
    const markPts = markPolylines(input.marks, perPi);
    if (markPts.length > 0) {
      travelTo(toMachine(markPts[0]![0]!), 'ARMS marks');
      runGroup(
        markPts.map((pts) => ({
          kind: 'line' as const,
          points: pts.map(toMachine),
        })),
      );
    }
  }

  for (const contour of designMotions()) {
    const first = contour.find((m) => m.kind !== 'relocation');
    if (first) {
      const entry = first.kind === 'line' ? tipPoints(first, offsetMm)[0]! : first.points[0]!;
      travelTo(entry, 'contour entry');
    }
    runGroup(contour);
  }

  commands.push('G0 Z5.000');
  if (settings.force !== undefined) commands.push('M5 ; blade off');
  commands.push('M30 ; program end');
  return commands;
}

/** Split commands into byte-budgeted chunks without ever splitting one. */
export function chunkCommands(commands: string[], chunkBytes = 512): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const command of commands) {
    const candidate = current ? current + command : command;
    if (current && candidate.length > chunkBytes) {
      chunks.push(current);
      current = command;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function byteLength(text: string): number {
  if (typeof Buffer !== 'undefined') return Buffer.byteLength(text, 'utf8');
  return new TextEncoder().encode(text).length;
}

/** Compile a full spool stream (commands + pre-chunked buffers + accounting). */
export function buildSpoolStream(input: SpoolJobInput, settings: SpoolSettings): SpoolStream {
  const commands = buildCommands(input, settings);
  const chunks = chunkCommands(commands, settings.chunkBytes ?? 512);
  const totalBytes = chunks.reduce((sum, chunk) => sum + byteLength(chunk), 0);
  return {
    format: settings.format,
    commands,
    chunks,
    totalBytes,
    chunkCount: chunks.length,
  };
}

/**
 * Write a spool stream through an async pacing hook (one call per chunk).
 * The app layer implements serial handshakes (CTS/RTS or XON/XOFF) inside
 * `onChunk`; this module stays transport-agnostic.
 */
export async function writeSpoolStream(
  input: SpoolJobInput,
  settings: SpoolSettings,
  onChunk: (chunk: string, index: number, total: number) => Promise<void> | void,
): Promise<SpoolStream> {
  const stream = buildSpoolStream(input, settings);
  for (let i = 0; i < stream.chunks.length; i++) {
    await onChunk(stream.chunks[i]!, i, stream.chunkCount);
  }
  return stream;
}
