/**
 * Script font auto-weld pass.
 *
 * Script/connected glyphs routinely self-overlap (entry and exit strokes
 * cross neighbouring letters). Cutting those outlines un-welded doubles the
 * blade over every overlap, burns material and leaves visible seams. This
 * pass performs exact boolean unions (Martinez-Rueda via `polygon-clipping`)
 * on overlapping glyph contours in world millimetres BEFORE cut spooling.
 *
 * Pipeline:
 *   VectorPdfCurve[] (mm, y-down, cubic anchors)
 *     → adaptive Bézier flattening (flatnessMm tolerance)
 *     → 2D polygon rings
 *     → exact union across all closed contours
 *     → MultiPolygon back to closed VectorPdfCurves (holes wound opposite)
 *
 * Open contours (pure strokes) cannot take part in a fill union and are
 * passed through untouched. Disjoint geometry is geometrically unchanged by
 * a union — the pass is therefore safe to run on every job, welding only
 * what genuinely overlaps.
 */

import polygonClipping from 'polygon-clipping';
import type { VectorPdfAnchor, VectorPdfCurve } from '../export/vector-pdf.js';

export interface ScriptWeldOptions {
  /** Maximum deviation of flattened polylines from true curves, mm (default 0.05). */
  flatnessMm?: number;
  /** Rings whose signed-area magnitude is below this are dropped as degenerate (default 1e-6). */
  epsilonMm2?: number;
}

export interface ScriptWeldResult {
  /** Welded curves: filled outlines replaced by their union; open/stroke contours preserved. */
  curves: VectorPdfCurve[];
  stats: {
    inputContours: number;
    weldedContours: number;
    outputContours: number;
    /** True when at least two input contours actually overlapped and merged. */
    merged: boolean;
  };
}

type Ring = Array<[number, number]>;

/** Cubic Bézier point evaluation (de Casteljau at t). */
function cubicAt(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  t: number,
): { x: number; y: number } {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
  };
}

/** Number of segments needed so chord error ≤ flatness for this control cage. */
function segmentCountFor(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  flatness: number,
): number {
  // Control-polygon length upper-bounds the arc; polylength / 8·flatness is a
  // standard conservative estimate (Naylor / "adaptive flatness" heuristic).
  const poly =
    Math.hypot(p1.x - p0.x, p1.y - p0.y) +
    Math.hypot(p2.x - p1.x, p2.y - p1.y) +
    Math.hypot(p3.x - p2.x, p3.y - p2.y);
  return Math.min(64, Math.max(4, Math.ceil(poly / (8 * flatness))));
}

/** Flatten one curve's anchor chain into polyline points (mm). */
export function flattenCurveAnchors(
  anchors: VectorPdfAnchor[],
  closed: boolean,
  flatnessMm: number,
): Array<{ x: number; y: number }> {
  const count = closed ? anchors.length : anchors.length - 1;
  const points: Array<{ x: number; y: number }> = [];
  if (anchors.length === 0) return points;
  points.push({ x: anchors[0]!.x, y: anchors[0]!.y });
  for (let i = 0; i < count; i++) {
    const curr = anchors[i]!;
    const next = anchors[(i + 1) % anchors.length]!;
    const steps = segmentCountFor(
      curr,
      curr.handleOut ?? curr,
      next.handleIn ?? next,
      next,
      flatnessMm,
    );
    for (let s = 1; s <= steps; s++) {
      points.push(cubicAt(curr, curr.handleOut ?? curr, next.handleIn ?? next, next, s / steps));
    }
  }
  return points;
}

function signedArea(ring: Ring): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[(i + 1) % ring.length]!;
    area += x1 * y2 - x2 * y1;
  }
  return area / 2;
}

function reverseRing(ring: Ring): Ring {
  return [...ring].reverse();
}

/** Ray-casting point-in-ring test on the first vertex of `candidate`. */
function ringContainsVertex(ring: Ring, candidate: Ring): boolean {
  const [px, py] = candidate[0]!;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    const intersects = yi > py !== yj > py && px < ((xj! - xi!) * (py! - yi!)) / (yj! - yi!) + xi!;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Groups flat rings into Polygon structures (outer + contained holes) using
 * smallest-containing-outer assignment. This must happen BEFORE any union:
 * glyph counters (inside of o/e/a…) are separate rings in font outlines,
 * and unioning them as independent solids would fill the holes back in.
 */
export function ringsToPolygons(rings: Ring[], epsilonMm2 = 1e-6): Ring[][] {
  const usable = rings.filter((ring) => Math.abs(signedArea(ring)) > epsilonMm2);
  // Largest first so an outer is always registered before its counters.
  usable.sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));

  const outers: Ring[] = [];
  const holes: Ring[][] = [];
  for (const ring of usable) {
    let owner = -1;
    let ownerArea = Infinity;
    for (let i = 0; i < outers.length; i++) {
      const area = Math.abs(signedArea(outers[i]!));
      if (area < ownerArea && ringContainsVertex(outers[i]!, ring)) {
        owner = i;
        ownerArea = area;
      }
    }
    if (owner >= 0) {
      holes[owner]!.push(ring);
    } else {
      outers.push(ring);
      holes.push([]);
    }
  }
  return outers.map((outer, i) => [outer, ...holes[i]!]);
}

/**
 * Exact boolean union across whole polygons (each entry = [outer, ...holes]).
 * Returns multipolygon rings with holes wound opposite to their outer so
 * downstream nonzero-fill consumers never depend on library conventions.
 */
export function unionRings(polys: Ring[][], epsilonMm2 = 1e-6): Ring[][] {
  const usable = polys.filter((poly) => poly.length > 0 && Math.abs(signedArea(poly[0]!)) > epsilonMm2);
  if (usable.length === 0) return [];

  const geom = usable as unknown as polygonClipping.MultiPolygon;
  const result = polygonClipping.union(geom);

  // Normalize winding deterministically: each hole must wind OPPOSITE its
  // outer so nonzero-fill consumers are safe regardless of library version.
  return result.map((polygon) =>
    polygon
      .map((ring) =>
        ring.length > 1 &&
        ring[0]![0] === ring[ring.length - 1]![0] &&
        ring[0]![1] === ring[ring.length - 1]![1]
          ? ring.slice(0, -1)
          : [...ring],
      )
      .map((ring, index) => {
        if (index === 0) return ring as Ring;
        const outerSign = Math.sign(signedArea(polygon[0] as Ring));
        return Math.sign(signedArea(ring as Ring)) === outerSign
          ? reverseRing(ring as Ring)
          : (ring as Ring);
      }),
  );
}

/**
 * Weld overlapping script-glyph outlines prior to cut spooling.
 * See module header for the pipeline contract.
 */
export function weldScriptGlyphCurves(
  curves: VectorPdfCurve[],
  options: ScriptWeldOptions = {},
): ScriptWeldResult {
  const flatnessMm = options.flatnessMm ?? 0.05;
  const epsilonMm2 = options.epsilonMm2 ?? 1e-6;

  const passthrough: VectorPdfCurve[] = [];
  const weldable: VectorPdfCurve[] = [];

  for (const curve of curves) {
    // Only CLOSED, filled outlines participate in a fill union.
    if (curve.closed && curve.anchors.length >= 3 && curve.fillColor && curve.fillColor !== 'transparent') {
      weldable.push(curve);
    } else {
      passthrough.push(curve);
    }
  }

  const rings: Ring[] = weldable.map((curve) => {
    const pts = flattenCurveAnchors(curve.anchors, true, flatnessMm);
    return pts.map((p) => [p.x, p.y] as [number, number]);
  });

  // Group counters with their outers first, THEN union — see ringsToPolygons.
  const multipolygon = unionRings(ringsToPolygons(rings, epsilonMm2), epsilonMm2);
  const paint = {
    fillColor: weldable[0]?.fillColor ?? '#000000',
    strokeColor: undefined,
    strokeWidthMm: undefined,
  };

  const output: VectorPdfCurve[] = multipolygon.map((polygon) =>
    polygon.map((ring) => ({
      anchors: ring.map(([x, y]) => ({ x, y })),
      closed: true,
      ...paint,
    })),
  ).flat();

  return {
    curves: [...output, ...passthrough],
    stats: {
      inputContours: weldable.length,
      weldedContours: rings.length,
      outputContours: multipolygon.reduce((sum, polygon) => sum + polygon.length, 0),
      merged: multipolygon.length < rings.length || output.length < weldable.length,
    },
  };
}
