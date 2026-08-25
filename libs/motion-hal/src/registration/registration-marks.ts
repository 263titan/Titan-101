/**
 * Registration mark generator — print-and-cut alignment geometry in world mm.
 *
 * Produces pure line/circle geometry (no SVG strings, no DOM) so spoolers,
 * overlays and export paths all consume the same source of truth. Marks sit
 * OUTSIDE the artwork bounds at a configurable margin, opening inward:
 *
 *   4-corner-L   — bare L bracket per corner (classic crop marks)
 *   graphtec-arms — L bracket plus a concentric locator ring (ARMS-style)
 *   circle-cross — crosshair inside a ring (optical-camera friendly)
 */

export interface RegistrationBoundsMm {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type RegistrationMarkStyle = '4-corner-L' | 'graphtec-arms' | 'circle-cross';

export type RegistrationCorner = 'tl' | 'tr' | 'bl' | 'br';

export interface RegistrationMarkConfig {
  style?: RegistrationMarkStyle;
  /** Gap between artboard edge and the mark cell, mm (default 5). */
  marginMm?: number;
  /** L arm length / crosshair span, mm (default 5). */
  markSizeMm?: number;
  /** Nominal stroke weight, mm (default 0.8). Informational for cut output. */
  thicknessMm?: number;
}

export interface RegistrationMark {
  corner: RegistrationCorner;
  /** Outer reference corner of the mark cell (artboard-side anchor). */
  position: { x: number; y: number };
  segments: Array<[{ x: number; y: number }, { x: number; y: number }]>;
  circle?: { center: { x: number; y: number }; radiusMm: number };
}

export interface RegistrationLayout {
  marks: RegistrationMark[];
  style: Required<Pick<RegistrationMarkConfig, 'style' | 'marginMm' | 'markSizeMm' | 'thicknessMm'>>;
  /** Total media footprint including margins — use to size the sheet. */
  outerBoundsMm: RegistrationBoundsMm;
}

/**
 * Generate four registration marks around an artboard rectangle.
 * All coordinates are absolute millimetres; marks never overlap the bounds.
 */
export function generateRegistrationMarks(
  boundsMm: RegistrationBoundsMm,
  config: RegistrationMarkConfig = {}
): RegistrationLayout {
  const style = config.style ?? '4-corner-L';
  const margin = Math.max(0.5, config.marginMm ?? 5);
  const size = Math.max(1, config.markSizeMm ?? 5);
  const thickness = Math.max(0.1, config.thicknessMm ?? 0.8);

  const left = boundsMm.x - margin;
  const top = boundsMm.y - margin;
  const right = boundsMm.x + boundsMm.width + margin;
  const bottom = boundsMm.y + boundsMm.height + margin;

  // Cell origin = the corner of the mark nearest the artboard's own corner.
  const corners: Array<{ corner: RegistrationCorner; ox: number; oy: number; dx: number; dy: number }> = [
    { corner: 'tl', ox: left, oy: top, dx: size, dy: size },
    { corner: 'tr', ox: right, oy: top, dx: -size, dy: size },
    { corner: 'bl', ox: left, oy: bottom, dx: size, dy: -size },
    { corner: 'br', ox: right, oy: bottom, dx: -size, dy: -size },
  ];

  const marks: RegistrationMark[] = corners.map(({ corner, ox, oy, dx, dy }) => {
    const segments: RegistrationMark['segments'] = [];

    if (style === 'circle-cross') {
      // Crosshair centred in the cell, arms of length `size`.
      const cx = ox + dx / 2;
      const cy = oy + dy / 2;
      const half = size / 2;
      const sx = Math.sign(dx);
      const sy = Math.sign(dy);
      segments.push([{ x: cx - half * sx, y: cy }, { x: cx + half * sx, y: cy }]);
      segments.push([{ x: cx, y: cy - half * sy }, { x: cx, y: cy + half * sy }]);
      return {
        corner,
        position: { x: ox, y: oy },
        segments,
        circle: { center: { x: cx, y: cy }, radiusMm: size * 0.55 },
      };
    }

    // L bracket hugging the cell corner, arms running toward the artboard.
    segments.push([{ x: ox, y: oy }, { x: ox + dx, y: oy }]);
    segments.push([{ x: ox, y: oy }, { x: ox, y: oy + dy }]);

    if (style === 'graphtec-arms') {
      // Locator ring centred on the L's inner elbow.
      return {
        corner,
        position: { x: ox, y: oy },
        segments,
        circle: {
          center: { x: ox + dx / 2, y: oy + dy / 2 },
          radiusMm: size * 0.75,
        },
      };
    }

    return { corner, position: { x: ox, y: oy }, segments };
  });

  return {
    marks,
    style: { style, marginMm: margin, markSizeMm: size, thicknessMm: thickness },
    outerBoundsMm: {
      x: Math.min(left, right) - (style === 'circle-cross' ? size * 0.05 : 0),
      y: Math.min(top, bottom),
      width: Math.abs(right - left) + (style === 'graphtec-arms' || style === 'circle-cross' ? size * 0.1 : 0),
      height: Math.abs(bottom - top) + (style === 'graphtec-arms' || style === 'circle-cross' ? size * 0.1 : 0),
    },
  };
}
