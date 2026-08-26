// ─────────────────────────────────────────────────────────────────────────────
// Motion HAL — Automatic Registration Mark System (ARMS) mark generation.
//
// Pure geometry + command emitters for optical print-and-cut fiducials, with
// brand-faithful presets:
//   • L-brackets            (Graphtec ARMS 8.0, GCC AAS II, Roland, AM.CO.ZA)
//   • Square+L asymmetric   (Silhouette Cameo/Portrait/Curio Type-1: solid
//                            square TL + open L-brackets TR/BL — orientation
//                            is forced so a flipped sheet fails fast)
//   • Solid squares/circles (Summa OPOS-X 3mm squares, Siser CCD 5mm squares,
//                            Teneth/SkyCut camera ARMS)
//   • Crosshairs            (USCutter red-laser variant, PCut/Refine/Vevor/
//                            Redsail families, generic fallback)
//   • Matrix intermediate marks (Graphtec ARMS-Matrix / GCC Segment style:
//                            drift compensation on long media runs)
//
// No I/O: everything here is deterministic and unit-testable.
// ─────────────────────────────────────────────────────────────────────────────

export type ArmsCornerId = 'tl' | 'tr' | 'br' | 'bl';

/** Physical fiducial families an optical sensor can detect. */
export type ArmsMarkKind = 'l-bracket' | 'square-l' | 'solid-square' | 'solid-circle' | 'crosshair';

export type ArmsMarkStyle =
  | 'graphtec-arms'
  | 'silhouette-auto'
  | 'gcc-aas'
  | 'summa-opos'
  | 'roland-camm'
  | 'am-vauto'
  | 'uscutter-laser'
  | 'teneth-camera'
  | 'secabo-arms'
  | 'generic-crosshair';

export interface ArmsMarkSpec {
  style: ArmsMarkStyle;
  label: string;
  kind: ArmsMarkKind;
  /** Fiducial footprint in mm (bracket arm span, square side, circle diameter). */
  sizeMm: number;
  /** Default gap between the artwork bounding box and each mark centre, mm. */
  cornerMarginMm: number;
  /** Cross hairline length as a fraction of sizeMm/2 (crosshair family only). */
  crossRatio?: number;
  /**
   * Nominal blade-to-optical-sensor distance in mm. Used during spooling to
   * compensate detection coordinates before cutting resumes after a scan.
   */
  sensorOffsetMm: number;
  /** Corner scan order the driver family typically uses during mark detection. */
  detectionOrder: ArmsCornerId[];
  /** True when the family expects marks to be cut material, not just printed. */
  supportsCutMarks: boolean;
  /** Matrix-mode spacing along long runs; null when the family has no matrix mode. */
  matrixSpacingMm: number | null;
}

export interface PointMm {
  x: number;
  y: number;
}

export interface ArmsBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ArmsMarkPrimitive =
  | { kind: 'circle'; cx: number; cy: number; r: number; filled: boolean }
  | { kind: 'square'; x: number; y: number; w: number; h: number; filled: boolean }
  | { kind: 'segment'; x1: number; y1: number; x2: number; y2: number };

export interface ArmsPlacedMark {
  corner: ArmsCornerId;
  centre: PointMm;
  primitives: ArmsMarkPrimitive[];
}

export interface ArmsMarkLayout {
  spec: ArmsMarkSpec;
  bounds: ArmsBounds;
  cornerMarginMm: number;
  marks: ArmsPlacedMark[];
  /** Scan order resolved against the spec (3 entries for Silhouette Type-1). */
  order: ArmsCornerId[];
  /** Flat cut/render geometry for all placed marks, mm units, y-down canvas space. */
  geometry: ArmsMarkPrimitive[];
}

export interface ArmsLayoutOptions {
  cornerMarginMm?: number;
  /** Add intermediate matrix marks along the longer axis (drift compensation). */
  matrixMode?: boolean;
}

const CORNERS: ArmsCornerId[] = ['tl', 'tr', 'br', 'bl'];

/**
 * Brand-family mark specifications. Geometry follows published mark sheets;
 * margins/sensor offsets are nominal industry figures.
 */
const ARMS_MARK_SPECS: Record<ArmsMarkStyle, ArmsMarkSpec> = {
  'graphtec-arms': {
    style: 'graphtec-arms',
    label: 'Graphtec ARMS 8.0 (4-point L-marks)',
    kind: 'l-bracket',
    sizeMm: 5,
    cornerMarginMm: 10,
    sensorOffsetMm: 30,
    detectionOrder: ['bl', 'br', 'tr', 'tl'],
    supportsCutMarks: false,
    matrixSpacingMm: 300,
  },
  'silhouette-auto': {
    style: 'silhouette-auto',
    label: 'Silhouette Auto-Registration (Type 1: square + 2 L-brackets)',
    kind: 'square-l',
    sizeMm: 5,
    cornerMarginMm: 12,
    sensorOffsetMm: 0,
    detectionOrder: ['tl', 'tr', 'bl'],
    supportsCutMarks: true,
    matrixSpacingMm: null,
  },
  'gcc-aas': {
    style: 'gcc-aas',
    label: 'GCC AAS II positioning (L-marks)',
    kind: 'l-bracket',
    sizeMm: 5,
    cornerMarginMm: 10,
    sensorOffsetMm: 22,
    detectionOrder: ['tl', 'tr', 'br', 'bl'],
    supportsCutMarks: false,
    matrixSpacingMm: 400,
  },
  'summa-opos': {
    style: 'summa-opos',
    label: 'Summa OPOS-X (solid squares)',
    kind: 'solid-square',
    sizeMm: 3,
    cornerMarginMm: 15,
    sensorOffsetMm: 20,
    detectionOrder: ['tl', 'tr', 'br', 'bl'],
    supportsCutMarks: false,
    matrixSpacingMm: 250,
  },
  'roland-camm': {
    style: 'roland-camm',
    label: 'Roland CAMM-1 quad-point crop (L-brackets)',
    kind: 'l-bracket',
    sizeMm: 4,
    cornerMarginMm: 20,
    sensorOffsetMm: 25,
    detectionOrder: ['tl', 'tr', 'br', 'bl'],
    supportsCutMarks: true,
    matrixSpacingMm: null,
  },
  'am-vauto': {
    style: 'am-vauto',
    label: 'AM.CO.ZA V-Auto ARMS (L-brackets)',
    kind: 'l-bracket',
    sizeMm: 5,
    cornerMarginMm: 12,
    sensorOffsetMm: 28,
    detectionOrder: ['br', 'bl', 'tl', 'tr'],
    supportsCutMarks: true,
    matrixSpacingMm: null,
  },
  'uscutter-laser': {
    style: 'uscutter-laser',
    label: 'USCutter TITAN ARMS / red laser (crosshairs)',
    kind: 'crosshair',
    sizeMm: 5,
    crossRatio: 1.6,
    cornerMarginMm: 10,
    sensorOffsetMm: 18,
    detectionOrder: ['tl', 'tr', 'br', 'bl'],
    supportsCutMarks: true,
    matrixSpacingMm: null,
  },
  'teneth-camera': {
    style: 'teneth-camera',
    label: 'Teneth/SkyCut camera ARMS (solid squares)',
    kind: 'solid-square',
    sizeMm: 4,
    cornerMarginMm: 12,
    sensorOffsetMm: 0,
    detectionOrder: ['tl', 'tr', 'br', 'bl'],
    supportsCutMarks: true,
    matrixSpacingMm: null,
  },
  'secabo-arms': {
    style: 'secabo-arms',
    label: 'Secabo / Saga T-series ARMS (L-brackets)',
    kind: 'l-bracket',
    sizeMm: 4,
    cornerMarginMm: 10,
    sensorOffsetMm: 20,
    detectionOrder: ['tl', 'tr', 'br', 'bl'],
    supportsCutMarks: false,
    matrixSpacingMm: null,
  },
  'generic-crosshair': {
    style: 'generic-crosshair',
    label: 'Generic crosshair fiducials (ring + cross)',
    kind: 'crosshair',
    sizeMm: 5,
    crossRatio: 1.6,
    cornerMarginMm: 10,
    sensorOffsetMm: 0,
    detectionOrder: ['tl', 'tr', 'br', 'bl'],
    supportsCutMarks: true,
    matrixSpacingMm: null,
  },
};

/** Resolve the mark spec for a registry brand name and optical capability. */
export function resolveArmsMarkSpec(brand: string | undefined, supportsOpticalEye: boolean): ArmsMarkSpec {
  const normalized = (brand ?? '').toLowerCase();
  if (normalized.includes('graphtec')) return ARMS_MARK_SPECS['graphtec-arms'];
  if (normalized.includes('silhouette')) return ARMS_MARK_SPECS['silhouette-auto'];
  if (normalized.includes('gcc')) return ARMS_MARK_SPECS['gcc-aas'];
  if (normalized.includes('summa')) return ARMS_MARK_SPECS['summa-opos'];
  if (normalized.includes('roland')) return ARMS_MARK_SPECS['roland-camm'];
  if (normalized.includes('am.co.za') || normalized.includes('v-smart') || normalized.includes('v-auto')) return ARMS_MARK_SPECS['am-vauto'];
  if (
    normalized.includes('uscutter') || normalized.includes('us cutter') ||
    normalized.includes('titan') || normalized.includes('laserpoint')
  ) {
    return ARMS_MARK_SPECS['uscutter-laser'];
  }
  if (normalized.includes('teneth') || normalized.includes('ukcutter') || normalized.includes('skycut')) return ARMS_MARK_SPECS['teneth-camera'];
  if (normalized.includes('secabo') || normalized.includes('saga')) return ARMS_MARK_SPECS['secabo-arms'];
  if (!supportsOpticalEye) {
    // Manual-alignment machines still benefit from printable/cuttable corner ticks.
    return ARMS_MARK_SPECS['generic-crosshair'];
  }
  // Optical-capable brands without a dedicated preset (Creation PCut,
  // Refine/Redsail, Vevor): red-laser/light sensors reading crosshairs.
  if (
    normalized.includes('creation') || normalized.includes('pcut') ||
    normalized.includes('refine') || normalized.includes('redsail') || normalized.includes('vevor')
  ) {
    return ARMS_MARK_SPECS['uscutter-laser'];
  }
  return ARMS_MARK_SPECS['generic-crosshair'];
}

export function getArmsMarkSpec(style: ArmsMarkStyle): ArmsMarkSpec {
  return ARMS_MARK_SPECS[style];
}

export function listArmsMarkStyles(): Array<{ style: ArmsMarkStyle; spec: ArmsMarkSpec }> {
  return Object.values(ARMS_MARK_SPECS).map((spec) => ({ style: spec.style, spec }));
}

/**
 * Open L-bracket whose legs run along the artwork edges, opening toward the
 * sheet interior so sensors scan both orthogonal lines around the corner.
 */
function bracketForCorner(corner: ArmsCornerId, centre: PointMm, arm: number): ArmsMarkPrimitive[] {
  const inwardX = corner === 'tl' || corner === 'bl' ? 1 : -1;
  const inwardY = corner === 'tl' || corner === 'tr' ? 1 : -1;
  return [
    { kind: 'segment', x1: centre.x, y1: centre.y, x2: centre.x + inwardX * arm, y2: centre.y },
    { kind: 'segment', x1: centre.x, y1: centre.y, x2: centre.x, y2: centre.y + inwardY * arm },
  ];
}

function primitivesForKind(spec: ArmsMarkSpec, corner: ArmsCornerId, centre: PointMm): ArmsMarkPrimitive[] {
  const half = spec.sizeMm / 2;
  switch (spec.kind) {
    case 'l-bracket':
      return bracketForCorner(corner, centre, half);
    case 'square-l':
      // Silhouette Type-1: solid filled square at TL only; open brackets elsewhere.
      return corner === 'tl'
        ? [{ kind: 'square', x: centre.x - half, y: centre.y - half, w: spec.sizeMm, h: spec.sizeMm, filled: true }]
        : bracketForCorner(corner, centre, half);
    case 'solid-square':
      return [{ kind: 'square', x: centre.x - half, y: centre.y - half, w: spec.sizeMm, h: spec.sizeMm, filled: true }];
    case 'solid-circle':
      return [{ kind: 'circle', cx: centre.x, cy: centre.y, r: half, filled: true }];
    case 'crosshair': {
      const reach = half * (spec.crossRatio ?? 1.6);
      const prims: ArmsMarkPrimitive[] = [
        { kind: 'segment', x1: centre.x - reach, y1: centre.y, x2: centre.x + reach, y2: centre.y },
        { kind: 'segment', x1: centre.x, y1: centre.y - reach, x2: centre.x, y2: centre.y + reach },
      ];
      // Generic preset draws a thin outline ring around the cross for contrast.
      if (spec.style === 'generic-crosshair') {
        prims.push({ kind: 'circle', cx: centre.x, cy: centre.y, r: half, filled: false });
      }
      return prims;
    }
  }
}

/**
 * Generate the fiducial layout around an artwork bounding box.
 * Y grows downward (canvas space); command emitters flip to machine space.
 *
 * `matrixMode` inserts intermediate L-marks every `matrixSpacingMm` between
 * corner centres along the horizontal edges (max 16 per edge), mirroring
 * Graphtec ARMS-Matrix / GCC Segment drift compensation.
 */
export function generateArmsMarkLayout(
  bounds: ArmsBounds,
  spec: ArmsMarkSpec,
  options?: ArmsLayoutOptions,
): ArmsMarkLayout {
  const cornerMarginMm = Math.max(0, options?.cornerMarginMm ?? spec.cornerMarginMm);
  const left = bounds.x - cornerMarginMm;
  const right = bounds.x + bounds.width + cornerMarginMm;
  const top = bounds.y - cornerMarginMm;
  const bottom = bounds.y + bounds.height + cornerMarginMm;

  const centres: Record<ArmsCornerId, PointMm> = {
    tl: { x: left, y: top },
    tr: { x: right, y: top },
    br: { x: right, y: bottom },
    bl: { x: left, y: bottom },
  };

  const place = (corner: ArmsCornerId): ArmsPlacedMark => ({
    corner,
    centre: centres[corner],
    primitives: primitivesForKind(spec, corner, centres[corner]),
  });

  const cornersToPlace = spec.kind === 'square-l' ? [...spec.detectionOrder] : CORNERS;
  const marks = cornersToPlace.map(place);

  if (options?.matrixMode && spec.matrixSpacingMm !== null && spec.matrixSpacingMm > 0) {
    const span = right - left;
    const count = Math.min(16, Math.floor(span / spec.matrixSpacingMm));
    for (let i = 1; i <= count; i++) {
      const t = i / (count + 1);
      for (const edge of [
        { y: top, corner: 'tl' as ArmsCornerId },
        { y: bottom, corner: 'bl' as ArmsCornerId },
      ]) {
        const centre = { x: left + span * t, y: edge.y };
        marks.push({
          corner: edge.corner,
          centre,
          primitives: bracketForCorner(edge.corner, centre, Math.min(3, spec.sizeMm / 2)),
        });
      }
    }
  }

  const geometry = marks.flatMap((mark) => mark.primitives);
  return { spec, bounds, cornerMarginMm, marks, order: [...spec.detectionOrder], geometry };
}

/** SVG path data (mm-space, y-down) covering all stroke geometry. */
export function armsLayoutToSvgPathData(layout: ArmsMarkLayout, segmentsPerCircle = 16): string {
  const parts: string[] = [];
  const twoPi = Math.PI * 2;
  for (const prim of layout.geometry) {
    if (prim.kind === 'circle') {
      for (let i = 0; i <= segmentsPerCircle; i++) {
        const angle = (i / segmentsPerCircle) * twoPi;
        parts.push(`${i === 0 ? 'M' : 'L'}${round3(prim.cx + Math.cos(angle) * prim.r)} ${round3(prim.cy + Math.sin(angle) * prim.r)}`);
      }
    } else if (prim.kind === 'square') {
      parts.push(`M${round3(prim.x)} ${round3(prim.y)}H${round3(prim.x + prim.w)}V${round3(prim.y + prim.h)}H${round3(prim.x)}Z`);
    } else {
      parts.push(`M${round3(prim.x1)} ${round3(prim.y1)}L${round3(prim.x2)} ${round3(prim.y2)}`);
    }
  }
  return parts.join('');
}

interface MachinePoint {
  x: number;
  y: number;
}

function polylineForPrimitives(
  layout: ArmsMarkLayout,
  segmentsPerCircle: number,
  transform: (p: PointMm) => MachinePoint,
): MachinePoint[][] {
  const polylines: MachinePoint[][] = [];
  const twoPi = Math.PI * 2;
  for (const prim of layout.geometry) {
    if (prim.kind === 'circle') {
      const pts: MachinePoint[] = [];
      for (let i = 0; i <= segmentsPerCircle; i++) {
        const angle = (i / segmentsPerCircle) * twoPi;
        pts.push(transform({ x: prim.cx + Math.cos(angle) * prim.r, y: prim.cy + Math.sin(angle) * prim.r }));
      }
      polylines.push(pts);
    } else if (prim.kind === 'square') {
      polylines.push([
        transform({ x: prim.x, y: prim.y }),
        transform({ x: prim.x + prim.w, y: prim.y }),
        transform({ x: prim.x + prim.w, y: prim.y + prim.h }),
        transform({ x: prim.x, y: prim.y + prim.h }),
        transform({ x: prim.x, y: prim.y }),
      ]);
    } else {
      polylines.push([
        transform({ x: prim.x1, y: prim.y1 }),
        transform({ x: prim.x2, y: prim.y2 }),
      ]);
    }
  }
  return polylines;
}

function flipY(layout: ArmsMarkLayout, p: PointMm): MachinePoint {
  // Canvas space is y-down; machine origins are y-up relative to the artwork.
  const maxY = layout.bounds.y + layout.bounds.height;
  return { x: round3(p.x), y: round3(maxY - p.y) };
}

/** HPGL-2 pen commands tracing all fiducial outlines. */
export function armsLayoutToHpgl2(layout: ArmsMarkLayout, segmentsPerCircle = 16): string {
  const out: string[] = [];
  for (const line of polylineForPrimitives(layout, segmentsPerCircle, (p) => flipY(layout, p))) {
    out.push(`PU${line[0]!.x},${line[0]!.y};`);
    for (let i = 1; i < line.length; i++) {
      const pt = line[i]!;
      out.push(`PD${pt.x},${pt.y};`);
    }
  }
  return out.join('');
}

/** GPGL (Graphtec-style) move/draw commands tracing the fiducials. */
export function armsLayoutToGpgl(layout: ArmsMarkLayout, segmentsPerCircle = 16): string {
  const out: string[] = [];
  for (const line of polylineForPrimitives(layout, segmentsPerCircle, (p) => flipY(layout, p))) {
    out.push(`M${line[0]!.x},${line[0]!.y}`);
    for (let i = 1; i < line.length; i++) {
      const pt = line[i]!;
      out.push(`D${pt.x},${pt.y}`);
    }
  }
  return out.join('\n');
}

/** G-code program fragment (mm units) drawing the fiducials. */
export function armsLayoutToGcode(
  layout: ArmsMarkLayout,
  opts?: { feedRate?: number; travelRate?: number; segmentsPerCircle?: number },
): string {
  const feed = opts?.feedRate ?? 1200;
  const travel = opts?.travelRate ?? 3000;
  const lines: string[] = ['G21 ; millimetres', `G0 F${travel}`, `G1 F${feed}`];
  for (const line of polylineForPrimitives(layout, opts?.segmentsPerCircle ?? 16, (p) => flipY(layout, p))) {
    lines.push(`G0 X${line[0]!.x} Y${line[0]!.y}`);
    for (let i = 1; i < line.length; i++) {
      const pt = line[i]!;
      lines.push(`G1 X${pt.x} Y${pt.y}`);
    }
  }
  return lines.join('\n');
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
