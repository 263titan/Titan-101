/**
 * Text-to-vector typography engine: converts strings into resolution-
 * independent VectorPdfCurve items using opentype.js glyph outlines.
 *
 * Layout happens in points (opentype native), then converts to world mm
 * once per anchor. Canvas y-down convention is preserved end-to-end; the
 * PDF emitter performs its own y-flip.
 */

import * as opentype from 'opentype.js';
import type { VectorPdfAnchor, VectorPdfCurve } from '../export/vector-pdf.js';

export type TextAlign = 'left' | 'center' | 'right';

export interface TypographyOptions {
  text: string;
  fontSizeMm: number;
  xMm: number;
  yMm: number;
  lineHeightMultiplier?: number; // default 1.2 em
  letterSpacingMm?: number;      // default 0
  align?: TextAlign;             // default 'left'
  fillColor?: string;            // default '#000000'
  strokeColor?: string;
}

const MM_TO_PT = 72 / 25.4;
const PT_TO_MM = 25.4 / 72;

/** One parsed glyph plus its scaled advance/kerning in points. */
interface LaidGlyph {
  glyph: opentype.Glyph;
  xOffsetPt: number;
}

export interface LineLayout {
  /** Glyphs with resolved x offsets, points relative to line start. */
  glyphs: LaidGlyph[];
  /** Total advance width of the line in points. */
  widthPt: number;
}

/**
 * Splits text into lines and resolves per-glyph advances + kerning.
 * Pure math — unit-testable without font binaries via injected glyph lists.
 */
export function layoutLine(
  font: Pick<opentype.Font, 'getKerningValue'>,
  entries: Array<{ glyph: opentype.Glyph; scalePtPerUnit: number }>,
  letterSpacingPt: number,
): LineLayout {
  const laid: LaidGlyph[] = [];
  let cursorPt = 0;
  for (let i = 0; i < entries.length; i++) {
    const { glyph, scalePtPerUnit } = entries[i]!;
    laid.push({ glyph, xOffsetPt: cursorPt });
    cursorPt += (glyph.advanceWidth ?? 0) * scalePtPerUnit;
    if (i < entries.length - 1) {
      // Kerning + tracking apply between glyphs only; trailing space would
      // inflate measured line width and skew center/right alignment.
      cursorPt += font.getKerningValue(glyph, entries[i + 1]!.glyph) * scalePtPerUnit;
      cursorPt += letterSpacingPt;
    }
  }
  return { glyphs: laid, widthPt: cursorPt };
}

/** Resolved geometry context for one rendered line. */
export interface RenderedLine {
  baselineYMm: number;
  startXMm: number;
}

/** Alignment shift spec: left → 0, center → −w/2, right → −w. */
export function alignShiftMm(
  align: TextAlign,
  lineWidthMm: number,
): number {
  if (align === 'center') return -lineWidthMm / 2;
  if (align === 'right') return -lineWidthMm;
  return 0;
}

/** Exact quadratic→cubic Bézier control-point promotion. */
export function quadToCubicControls(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
): [{ x: number; y: number }, { x: number; y: number }] {
  return [
    { x: p0.x + (2 / 3) * (p1.x - p0.x), y: p0.y + (2 / 3) * (p1.y - p0.y) },
    { x: p2.x + (2 / 3) * (p1.x - p2.x), y: p2.y + (2 / 3) * (p1.y - p2.y) },
  ];
}

type GlyphPathCommands = opentype.Path['commands'];

/**
 * Converts one glyph's path commands (already positioned, mm space) into
 * closed VectorPdfCurves — one per contour. M starts a contour, Z closes it,
 * C attaches cubic handles, Q promotes exactly to cubic handles.
 */
export function glyphCommandsToCurves(
  commands: GlyphPathCommands,
  paint: Pick<VectorPdfCurve, 'fillColor' | 'strokeColor' | 'strokeWidthMm'>,
): VectorPdfCurve[] {
  const curves: VectorPdfCurve[] = [];
  let anchors: VectorPdfAnchor[] = [];

  const flush = (closed: boolean) => {
    if (anchors.length > 0) {
      curves.push({ anchors, closed, ...paint });
      anchors = [];
    }
  };

  for (const cmd of commands) {
    switch (cmd.type) {
      case 'M':
        flush(false);
        anchors.push({ x: cmd.x!, y: cmd.y! });
        break;
      case 'L':
        anchors.push({ x: cmd.x!, y: cmd.y! });
        break;
      case 'C': {
        const prev = anchors[anchors.length - 1];
        if (!prev) break;
        prev.handleOut = { x: cmd.x1!, y: cmd.y1! };
        anchors.push({
          x: cmd.x!, y: cmd.y!,
          handleIn: { x: cmd.x2!, y: cmd.y2! },
        });
        break;
      }
      case 'Q': {
        const prev = anchors[anchors.length - 1];
        if (!prev) break;
        const q1 = { x: cmd.x1!, y: cmd.y1! };
        const p2 = { x: cmd.x!, y: cmd.y! };
        const [c1, c2] = quadToCubicControls(prev, q1, p2);
        prev.handleOut = c1;
        anchors.push({ x: p2.x, y: p2.y, handleIn: c2 });
        break;
      }
      case 'Z':
        flush(true);
        break;
    }
  }
  // Unclosed trailing contour: treated as open polyline outline.
  flush(false);
  return curves;
}

/**
 * Full pipeline: parse font buffer → layout lines (multi-line, kerning,
 * letter-spacing, alignment) → emit vector curves in world millimetres.
 */
export function convertTextToVectorCurves(
  fontBuffer: ArrayBuffer,
  options: TypographyOptions,
): VectorPdfCurve[] {
  const font = opentype.parse(fontBuffer);
  const {
    text, fontSizeMm, xMm, yMm,
    lineHeightMultiplier = 1.2,
    letterSpacingMm = 0,
    align = 'left',
    fillColor = '#000000',
    strokeColor,
  } = options;

  const fontSizePt = fontSizeMm * MM_TO_PT;
  const scalePtPerUnit = fontSizePt / font.unitsPerEm;
  const paint = { fillColor, strokeColor, strokeWidthMm: undefined };

  const curves: VectorPdfCurve[] = [];
  const lines = text.split('\n');
  const deltaY = fontSizeMm * lineHeightMultiplier;

  lines.forEach((line, k) => {
    const glyphs = font.stringToGlyphs(line);
    if (glyphs.length === 0) return;

    const laid = layoutLine(
      font,
      glyphs.map((glyph) => ({ glyph, scalePtPerUnit })),
      letterSpacingMm * MM_TO_PT,
    );

    const lineWidthMm = laid.widthPt * PT_TO_MM;
    const startX = xMm + alignShiftMm(align, lineWidthMm);
    const baselineY = yMm + k * deltaY;

    for (const { glyph, xOffsetPt } of laid.glyphs) {
      const path = glyph.getPath(
        (xOffsetPt) * PT_TO_MM + startX,
        baselineY,
        fontSizeMm,
        undefined,
        undefined,
      );
      // getPath emits mm-space commands when size is given in mm units
      // (opentype scales unitsPerEm by size/unitsPerEm — same ratio either way).
      curves.push(...glyphCommandsToCurves(path.commands, paint));
    }
  });

  return curves;
}
