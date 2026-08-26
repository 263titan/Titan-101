// ─────────────────────────────────────────────────────────────────────────────
// PlotSync artwork placement
// ALL formats land on canvas at their true physical size.
// Internal canvas unit: pixels at 96 dpi (CSS pixel standard).
//   1 mm  = 96 / 25.4 ≈ 3.7795 px
//   1 in  = 96 px
//   1 pt  = 96 / 72   ≈ 1.3333 px
//   1 cm  = 96 / 2.54 ≈ 37.795 px
// ─────────────────────────────────────────────────────────────────────────────

import {
  createEllipseShape,
  createGroupShape,
  createImageShape,
  createLineShape,
  createPathShape,
  createTextShape,
  type ArtworkAsset,
  type CanvasShape,
  type PathSegment,
  type Point2D,
  type Subpath,
} from './canvas-operations.js';

export interface ImportedArtwork {
  name: string;
  format: string;
  mimeType: string;
  dataUrl: string;
  renderedFrom?: string;
}

interface PlacementOptions {
  layerId: string;
  artboardWidth: number;
  artboardHeight: number;
}

const importStroke = '#1a1a2e';
const importStrokeWidth = 1;

// ── Physical unit conversion ───────────────────────────────────────────────
const PX_PER_MM   = 96 / 25.4;
const PX_PER_INCH = 96;
const PX_PER_CM   = 96 / 2.54;
const PX_PER_PT   = 96 / 72;

/**
 * Parse an SVG/CSS length value WITH its unit and return pixels.
 * e.g. "210mm" → 794.0, "8.5in" → 816, "595pt" → 793.3, "100" → 100 (px)
 */
function parseSvgLengthToPx(value: string | null): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  const match   = trimmed.match(/^([-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?)\s*(mm|cm|in|pt|pc|px|%)?$/i);
  if (!match) return null;
  const num  = Number.parseFloat(match[1]!);
  if (!Number.isFinite(num) || num <= 0) return null;
  const unit = (match[2] ?? 'px').toLowerCase();
  switch (unit) {
    case 'mm': return num * PX_PER_MM;
    case 'cm': return num * PX_PER_CM;
    case 'in': return num * PX_PER_INCH;
    case 'pt': return num * PX_PER_PT;
    case 'pc': return num * PX_PER_PT * 12;
    case 'px':
    default:   return num; // unitless or px = CSS pixels at 96dpi
  }
}

/** Bare unitless SVG length — used for path/shape coordinates (always userUnits). */
function parseSvgLength(value: string | null): number | null {
  if (!value) return null;
  const number = Number.parseFloat(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

/**
 * Read an SVG root element and return its real physical size in px.
 * Priority: explicit width/height with units > viewBox user units with aspect
 */
function getSvgPhysicalDimensions(root: Element): { width: number; height: number; userToPx: number } | null {
  const wAttr = root.getAttribute('width');
  const hAttr = root.getAttribute('height');
  const viewBox = root.getAttribute('viewBox')?.trim().split(/[ ,]+/).map(Number);
  const vbOk = viewBox?.length === 4 && viewBox.every(Number.isFinite) && viewBox[2]! > 0 && viewBox[3]! > 0;

  // Parse width / height with their CSS units
  const wPx = parseSvgLengthToPx(wAttr);
  const hPx = parseSvgLengthToPx(hAttr);

  if (wPx && hPx) {
    // userToPx: how many CSS pixels per viewBox user unit
    const userToPx = vbOk ? wPx / viewBox![2]! : 1;
    return { width: wPx, height: hPx, userToPx };
  }

  // Fallback: use viewBox size as px (unitless SVG — treat 1 user unit = 1px)
  if (vbOk) {
    return { width: viewBox![2]!, height: viewBox![3]!, userToPx: 1 };
  }

  return null;
}

/**
 * Clamp placement so very large artwork doesn't overflow the artboard.
 * Real size is PRESERVED — we only scale down if it won't fit, never up.
 */
function clampToArtboard(
  widthPx: number,
  heightPx: number,
  artboardW: number,
  artboardH: number,
): { width: number; height: number; scale: number } {
  const maxW = artboardW * 0.95;
  const maxH = artboardH * 0.95;
  const scale = Math.min(1, maxW / widthPx, maxH / heightPx);
  return { width: widthPx * scale, height: heightPx * scale, scale };
}

/**
 * Create real canvas objects from a desktop import payload. All formats land
 * at their true physical size. The user can resize afterward inside the studio.
 */
export async function createArtworkShapes(
  artwork: ImportedArtwork,
  options: PlacementOptions,
): Promise<CanvasShape[]> {
  // ── DXF ───────────────────────────────────────────────────────────────────
  // DXF model space is in millimetres by default (INSUNITS code 4 = mm).
  if (artwork.format.toLowerCase() === 'dxf') {
    const dxfShapes = parseDxfArtwork(decodeDataUrl(artwork.dataUrl), options.layerId);
    if (dxfShapes.length > 0) return placeDxfPhysically(dxfShapes, options);
    throw new Error('This DXF contains no supported LINE, CIRCLE, or LWPOLYLINE entities.');
  }

  // ── SVG ───────────────────────────────────────────────────────────────────
  if (artwork.format.toLowerCase() === 'svg') {
    const svgSource = decodeDataUrl(artwork.dataUrl);
    const doc  = new DOMParser().parseFromString(svgSource, 'image/svg+xml');
    const root = doc.documentElement;
    if (root && root.nodeName.toLowerCase() === 'svg') {
      const dims = getSvgPhysicalDimensions(root);
      if (dims) {
        const svgShapes = parseSvgArtwork(svgSource, options.layerId, dims.userToPx);
        if (svgShapes.length > 0) {
          const { width, height, scale } = clampToArtboard(dims.width, dims.height, options.artboardWidth, options.artboardHeight);
          const placed = scalePlacedShapes(svgShapes, scale, options.artboardWidth, options.artboardHeight, width, height);
          return [createGroupShape(placed, options.layerId, artwork.name)];
        }
      }
    }
    throw new Error('This SVG contains no editable vector elements or has no readable dimensions.');
  }

  // ── Raster images (PNG, JPEG, WEBP, GIF, BMP…) ───────────────────────────
  // Physical size = pixel dimensions ÷ image DPI (from metadata if available).
  // Default DPI: 96 (CSS standard) → 1 image pixel = 1 CSS pixel.
  const { widthPx, heightPx } = await getRasterPhysicalSizePx(artwork);
  const { width, height } = clampToArtboard(widthPx, heightPx, options.artboardWidth, options.artboardHeight);

  const asset: ArtworkAsset = {
    dataUrl: artwork.dataUrl,
    mimeType: artwork.mimeType,
    name: artwork.name,
    sourceFormat: artwork.format.toUpperCase(),
    renderedFrom: artwork.renderedFrom,
  };

  return [createImageShape({
    x: (options.artboardWidth  - width)  / 2,
    y: (options.artboardHeight - height) / 2,
  }, width, height, options.layerId, asset)];
}

// ── Raster DPI reader ──────────────────────────────────────────────────────

/**
 * Return the physical size of a raster image in CSS pixels (96 dpi base).
 * Reads DPI from PNG pHYs chunk or JPEG APP0/EXIF for accurate placement.
 */
async function getRasterPhysicalSizePx(
  artwork: ImportedArtwork,
): Promise<{ widthPx: number; heightPx: number }> {
  // Load image to get natural pixel dimensions
  const { naturalW, naturalH } = await loadImageNaturalSize(artwork.dataUrl);

  // Try to read embedded DPI from the raw bytes
  const dpi = await readImageDpi(artwork.dataUrl, artwork.format);
  // dpi may be null (no metadata) or the actual DPI
  const effectiveDpi = dpi ?? 96; // default: 96dpi CSS pixels

  // Convert pixel count to CSS pixels at 96dpi target
  const widthPx  = (naturalW / effectiveDpi) * PX_PER_INCH;
  const heightPx = (naturalH / effectiveDpi) * PX_PER_INCH;
  return { widthPx, heightPx };
}

function loadImageNaturalSize(dataUrl: string): Promise<{ naturalW: number; naturalH: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload  = () => resolve({ naturalW: img.naturalWidth  || img.width  || 600,
                                  naturalH: img.naturalHeight || img.height || 400 });
    img.onerror = () => resolve({ naturalW: 600, naturalH: 400 });
    img.src = dataUrl;
  });
}

/**
 * Read DPI from raw image bytes without a third-party library.
 * PNG: reads pHYs chunk (pixels-per-unit). JPEG: reads APP0 JFIF density.
 * Returns pixels-per-inch or null if not found / format not supported.
 */
async function readImageDpi(dataUrl: string, format: string): Promise<number | null> {
  try {
    const fmt = format.toLowerCase().replace('jpeg', 'jpg');
    const comma = dataUrl.indexOf(',');
    if (comma < 0) return null;
    const isBase64 = /;base64/.test(dataUrl.slice(0, comma));
    let bytes: Uint8Array;
    if (isBase64) {
      const binary = atob(dataUrl.slice(comma + 1));
      bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    } else {
      return null; // data-uri text — no binary DPI
    }

    if (fmt === 'png') return readPngDpi(bytes);
    if (fmt === 'jpg') return readJpegDpi(bytes);
    return null;
  } catch {
    return null;
  }
}

function readPngDpi(bytes: Uint8Array): number | null {
  // PNG signature: 8 bytes, then chunks.
  // pHYs chunk: 4 bytes length, "pHYs", ppu_x(4), ppu_y(4), unit(1)
  // unit=1 → pixels per metre; unit=0 → aspect ratio only
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const len  = readUint32BE(bytes, offset);
    const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8));
    if (type === 'pHYs') {
      const ppuX = readUint32BE(bytes, offset + 8);
      const unit = bytes[offset + 16];
      if (unit === 1 && ppuX > 0) {
        // Convert pixels-per-metre → DPI
        return Math.round(ppuX * 0.0254);
      }
      return null; // unit=0 = aspect ratio, not DPI
    }
    if (type === 'IDAT') break; // pHYs must come before IDAT
    offset += 12 + len;
  }
  return null;
}

function readJpegDpi(bytes: Uint8Array): number | null {
  // JPEG APP0 JFIF marker: FF E0, length, "JFIF\0", version(2), units(1), Xdensity(2), Ydensity(2)
  // units: 1=DPI, 2=DPCM
  let offset = 2; // skip SOI
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xFF) break;
    const marker = bytes[offset + 1]!;
    const segLen = readUint16BE(bytes, offset + 2);
    if (marker === 0xE0 && segLen >= 16) {
      // APP0
      const id = String.fromCharCode(...bytes.slice(offset + 4, offset + 9));
      if (id === 'JFIF\0') {
        const units    = bytes[offset + 11]!;
        const xDensity = readUint16BE(bytes, offset + 12);
        if (xDensity > 0) {
          if (units === 1) return xDensity;          // already DPI
          if (units === 2) return Math.round(xDensity * 2.54); // DPCM → DPI
        }
      }
    }
    if (marker === 0xDA) break; // SOS — no more metadata
    offset += 2 + segLen;
  }
  return null;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset]! << 24) | (bytes[offset+1]! << 16) | (bytes[offset+2]! << 8) | bytes[offset+3]!) >>> 0;
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset]! << 8) | bytes[offset+1]!) >>> 0;
}

function decodeDataUrl(dataUrl: string): string {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return '';
  const header = dataUrl.slice(0, comma);
  const payload = dataUrl.slice(comma + 1);
  if (!/;base64/i.test(header)) return decodeURIComponent(payload);
  const bytes = Uint8Array.from(atob(payload), (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

// ── SVG vector extraction ──────────────────────────────────────────────────

interface SvgMatrix { a: number; b: number; c: number; d: number; e: number; f: number }

interface SvgStyle {
  fill: string;
  stroke: string;
  strokeWidth: number;
  opacity: number;
  fontSize: number;
  fontFamily: string;
  visible: boolean;
}

const identityMatrix: SvgMatrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

function multiplyMatrix(left: SvgMatrix, right: SvgMatrix): SvgMatrix {
  return {
    a: left.a * right.a + left.c * right.b,
    b: left.b * right.a + left.d * right.b,
    c: left.a * right.c + left.c * right.d,
    d: left.b * right.c + left.d * right.d,
    e: left.a * right.e + left.c * right.f + left.e,
    f: left.b * right.e + left.d * right.f + left.f,
  };
}

function applyMatrix(matrix: SvgMatrix, point: Point2D): Point2D {
  return {
    x: matrix.a * point.x + matrix.c * point.y + matrix.e,
    y: matrix.b * point.x + matrix.d * point.y + matrix.f,
  };
}

function parseSvgTransform(value: string | null): SvgMatrix {
  if (!value) return identityMatrix;
  let result = identityMatrix;
  const transformPattern = /([a-z]+)\s*\(([^)]*)\)/gi;
  for (const match of value.matchAll(transformPattern)) {
    const name = match[1]!.toLowerCase();
    const values = (match[2] ?? '').split(/[ ,]+/).filter(Boolean).map(Number);
    let local = identityMatrix;
    if (name === 'matrix' && values.length >= 6) {
      local = { a: values[0]!, b: values[1]!, c: values[2]!, d: values[3]!, e: values[4]!, f: values[5]! };
    } else if (name === 'translate') {
      local = { ...identityMatrix, e: values[0] || 0, f: values[1] || 0 };
    } else if (name === 'scale') {
      const sx = values[0] ?? 1;
      local = { a: sx, b: 0, c: 0, d: values[1] ?? sx, e: 0, f: 0 };
    } else if (name === 'rotate') {
      const angle = ((values[0] ?? 0) * Math.PI) / 180;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      local = { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 };
      if (values.length >= 3) {
        const cx = values[1]!;
        const cy = values[2]!;
        local = multiplyMatrix(
          { ...identityMatrix, e: cx, f: cy },
          multiplyMatrix(local, { ...identityMatrix, e: -cx, f: -cy }),
        );
      }
    } else if (name === 'skewx') {
      local = { ...identityMatrix, c: Math.tan(((values[0] ?? 0) * Math.PI) / 180) };
    } else if (name === 'skewy') {
      local = { ...identityMatrix, b: Math.tan(((values[0] ?? 0) * Math.PI) / 180) };
    }
    result = multiplyMatrix(result, local);
  }
  return result;
}

type SvgCssRules = Record<string, Record<string, string>>;

function parseSvgStyle(node: Element, parent: SvgStyle, cssRules: SvgCssRules = {}): SvgStyle {
  const declarations: Record<string, string> = {};
  for (const className of (node.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)) {
    Object.assign(declarations, cssRules[className]);
  }
  const style = node.getAttribute('style') ?? '';
  for (const declaration of style.split(';')) {
    const separator = declaration.indexOf(':');
    if (separator > 0) declarations[declaration.slice(0, separator).trim().toLowerCase()] = declaration.slice(separator + 1).trim();
  }
  const read = (name: string): string | null => declarations[name] ?? node.getAttribute(name);
  const number = (name: string, fallback: number): number => {
    const parsed = Number.parseFloat(read(name) ?? '');
    return Number.isFinite(parsed) ? parsed : fallback;
  };
  const paint = (name: string, fallback: string): string => {
    const value = read(name)?.trim();
    if (!value || value === 'inherit') return fallback;
    if (value === 'none') return 'transparent';
    if (value === 'currentColor') return '#000000';
    return value;
  };
  const visibility = read('display') === 'none' || read('visibility') === 'hidden';
  return {
    fill: paint('fill', parent.fill),
    stroke: paint('stroke', parent.stroke),
    strokeWidth: number('stroke-width', parent.strokeWidth),
    opacity: Math.max(0, Math.min(1, parent.opacity * number('opacity', 1) * number('fill-opacity', 1))),
    fontSize: number('font-size', parent.fontSize),
    fontFamily: read('font-family') ?? parent.fontFamily,
    visible: parent.visible && !visibility,
  };
}

const defaultSvgStyle: SvgStyle = {
  fill: '#000000', stroke: 'transparent', strokeWidth: 1,
  opacity: 1, fontSize: 16, fontFamily: 'Inter, sans-serif', visible: true,
};

function parseSvgArtwork(source: string, layerId: string, userToPx = 1): CanvasShape[] {
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== 'svg') return [];

  const viewBox = root.getAttribute('viewBox')?.trim().split(/[ ,]+/).map(Number);
  // viewportMatrix offsets the viewBox origin; userToPx scales user units → CSS px
  const vbOffsetX = (viewBox?.length === 4 && viewBox.every(Number.isFinite)) ? -(viewBox[0] ?? 0) : 0;
  const vbOffsetY = (viewBox?.length === 4 && viewBox.every(Number.isFinite)) ? -(viewBox[1] ?? 0) : 0;
  const viewportMatrix: SvgMatrix = { ...identityMatrix, a: userToPx, d: userToPx,
    e: vbOffsetX * userToPx, f: vbOffsetY * userToPx };

  const result: CanvasShape[] = [];
  const cssRules: SvgCssRules = {};
  for (const styleNode of Array.from(root.querySelectorAll('style'))) {
    const css = styleNode.textContent ?? '';
    for (const match of css.matchAll(/\.([\w-]+)\s*\{([^}]*)\}/g)) {
      const declarations: Record<string, string> = {};
      for (const declaration of match[2]!.split(';')) {
        const separator = declaration.indexOf(':');
        if (separator > 0) declarations[declaration.slice(0, separator).trim().toLowerCase()] = declaration.slice(separator + 1).trim();
      }
      cssRules[match[1]!] = { ...(cssRules[match[1]!] ?? {}), ...declarations };
    }
  }

  const visit = (node: Element, parentStyle: SvgStyle, parentMatrix: SvgMatrix) => {
    const tag = (node.localName ?? node.nodeName).toLowerCase();
    if (tag === 'defs' || tag === 'clippath' || tag === 'mask' || tag === 'symbol' || tag === 'metadata' || tag === 'title' || tag === 'desc') return;
    const style = parseSvgStyle(node, parentStyle, cssRules);
    if (!style.visible) return;
    const matrix = multiplyMatrix(parentMatrix, parseSvgTransform(node.getAttribute('transform')));

    if (tag === 'g' || tag === 'svg') {
      for (const child of Array.from(node.children)) visit(child, style, matrix);
      return;
    }

    const addPath = (segments: PathSegment[], closed: boolean) => {
      if (segments.length < 2) return;
      const transformed = segments.map((segment) => ({
        ...segment,
        anchor: applyMatrix(matrix, segment.anchor),
        handleIn: segment.handleIn ? applyMatrix(matrix, segment.handleIn) : null,
        handleOut: segment.handleOut ? applyMatrix(matrix, segment.handleOut) : null,
      }));
      const shape = createPathShape(transformed, closed, layerId, style.stroke, style.fill, style.strokeWidth);
      result.push({ ...shape, opacity: style.opacity });
    };

    if (tag === 'path') {
      const subpaths = parseSvgPathData(node.getAttribute('d') ?? '');
      if (subpaths.length === 0) return;
      const nodeFillRule = (node.getAttribute('fill-rule') as 'evenodd' | 'nonzero') || 'evenodd';

      const transformedSubpaths = subpaths.map((subpath) => ({
        closed: subpath.closed,
        segments: subpath.segments.map((segment) => ({
          ...segment,
          anchor: applyMatrix(matrix, segment.anchor),
          handleIn: segment.handleIn ? applyMatrix(matrix, segment.handleIn) : null,
          handleOut: segment.handleOut ? applyMatrix(matrix, segment.handleOut) : null,
        })),
      })).filter((sp) => sp.segments.length >= 2);

      if (transformedSubpaths.length === 0) return;

      const allAnchors = transformedSubpaths.flatMap((sp) => sp.segments.map((s) => s.anchor));
      const minX = Math.min(...allAnchors.map((p) => p.x));
      const minY = Math.min(...allAnchors.map((p) => p.y));
      const maxX = Math.max(...allAnchors.map((p) => p.x));
      const maxY = Math.max(...allAnchors.map((p) => p.y));
      const primarySubpath = transformedSubpaths[0]!;

      const shape: CanvasShape = {
        id: `shape-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        type: 'path',
        layerId,
        x: Number.isFinite(minX) ? minX : 0,
        y: Number.isFinite(minY) ? minY : 0,
        width: Math.max(1, Number.isFinite(maxX - minX) ? maxX - minX : 1),
        height: Math.max(1, Number.isFinite(maxY - minY) ? maxY - minY : 1),
        rotation: 0,
        points: allAnchors,
        pathSegments: primarySubpath.segments,
        subpaths: transformedSubpaths,
        closed: primarySubpath.closed,
        text: '',
        fontSize: 14,
        fontFamily: 'Inter, sans-serif',
        stroke: style.stroke,
        fill: style.fill,
        strokeWidth: style.strokeWidth,
        opacity: style.opacity,
        fillRule: nodeFillRule,
      };

      result.push(shape);
      return;
    }
    if (tag === 'rect') {
      const x = parseSvgLength(node.getAttribute('x')) ?? 0;
      const y = parseSvgLength(node.getAttribute('y')) ?? 0;
      const width = parseSvgLength(node.getAttribute('width')) ?? 0;
      const height = parseSvgLength(node.getAttribute('height')) ?? 0;
      if (width > 0 && height > 0) addPath(rectangleSegments(x, y, width, height), true);
      return;
    }
    if (tag === 'circle' || tag === 'ellipse') {
      const cx = parseSvgLength(node.getAttribute('cx')) ?? 0;
      const cy = parseSvgLength(node.getAttribute('cy')) ?? 0;
      const rx = tag === 'circle' ? (parseSvgLength(node.getAttribute('r')) ?? 0) : (parseSvgLength(node.getAttribute('rx')) ?? 0);
      const ry = tag === 'circle' ? rx : (parseSvgLength(node.getAttribute('ry')) ?? 0);
      if (rx > 0 && ry > 0) addPath(ellipseSegments(cx, cy, rx, ry), true);
      return;
    }
    if (tag === 'line') {
      const x1 = parseSvgLength(node.getAttribute('x1')) ?? 0;
      const y1 = parseSvgLength(node.getAttribute('y1')) ?? 0;
      const x2 = parseSvgLength(node.getAttribute('x2')) ?? 0;
      const y2 = parseSvgLength(node.getAttribute('y2')) ?? 0;
      addPath(lineSegments({ x: x1, y: y1 }, { x: x2, y: y2 }), false);
      return;
    }
    if (tag === 'polygon' || tag === 'polyline') {
      const points = parseSvgPoints(node.getAttribute('points') ?? '');
      if (points.length >= 2) addPath(points.map(anchorToSegment), tag === 'polygon');
      return;
    }
    if (tag === 'image') {
      const href = node.getAttribute('href') ?? node.getAttribute('xlink:href');
      const width = parseSvgLength(node.getAttribute('width')) ?? 0;
      const height = parseSvgLength(node.getAttribute('height')) ?? 0;
      if (href && width > 0 && height > 0) {
        const x = parseSvgLength(node.getAttribute('x')) ?? 0;
        const y = parseSvgLength(node.getAttribute('y')) ?? 0;
        const position = applyMatrix(matrix, { x, y });
        const image = createImageShape(position, width, height, layerId, {
          dataUrl: href,
          mimeType: href.match(/^data:([^;,]+)/i)?.[1] ?? 'image/png',
          name: 'Embedded SVG image',
          sourceFormat: 'SVG',
        });
        result.push({ ...image, opacity: style.opacity, rotation: Math.atan2(matrix.b, matrix.a) });
      }
      return;
    }
    if (tag === 'text') {
      const value = node.textContent?.trim();
      if (!value) return;
      const x = parseSvgLength(node.getAttribute('x')) ?? 0;
      const y = parseSvgLength(node.getAttribute('y')) ?? 0;
      const position = applyMatrix(matrix, { x, y });
      const textShape = createTextShape(position, value, layerId, style.fill, style.fill, style.fontSize, style.fontFamily);
      result.push({
        ...textShape,
        stroke: style.stroke,
        strokeWidth: style.strokeWidth,
        opacity: style.opacity,
        rotation: Math.atan2(matrix.b, matrix.a),
      });
    }
  };

  visit(root, defaultSvgStyle, viewportMatrix);
  return result;
}

function rectangleSegments(x: number, y: number, width: number, height: number): PathSegment[] {
  return [
    anchorToSegment({ x, y }), anchorToSegment({ x: x + width, y }),
    anchorToSegment({ x: x + width, y: y + height }), anchorToSegment({ x, y: y + height }),
  ];
}

function ellipseSegments(cx: number, cy: number, rx: number, ry: number): PathSegment[] {
  const k = 0.5522847498;
  return [
    { anchor: { x: cx + rx, y: cy }, handleIn: { x: cx + rx, y: cy - k * ry }, handleOut: { x: cx + rx, y: cy + k * ry } },
    { anchor: { x: cx, y: cy + ry }, handleIn: { x: cx + k * rx, y: cy + ry }, handleOut: { x: cx - k * rx, y: cy + ry } },
    { anchor: { x: cx - rx, y: cy }, handleIn: { x: cx - rx, y: cy + k * ry }, handleOut: { x: cx - rx, y: cy - k * ry } },
    { anchor: { x: cx, y: cy - ry }, handleIn: { x: cx - k * rx, y: cy - ry }, handleOut: { x: cx + k * rx, y: cy - ry } },
  ];
}

function lineSegments(start: Point2D, end: Point2D): PathSegment[] {
  return [anchorToSegment(start), anchorToSegment(end)];
}

function parseSvgPoints(value: string): Point2D[] {
  const values = (value.match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? []).map(Number).filter(Number.isFinite);
  const points: Point2D[] = [];
  for (let index = 0; index + 1 < values.length; index += 2) points.push({ x: values[index]!, y: values[index + 1]! });
  return points;
}

interface ParsedSubpath { segments: PathSegment[]; closed: boolean }

function parseSvgPathData(source: string): ParsedSubpath[] {
  const tokens = source.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? [];
  const subpaths: ParsedSubpath[] = [];
  let index = 0;
  let command = '';
  let previousCommand = '';
  let current: Point2D = { x: 0, y: 0 };
  let start: Point2D = { x: 0, y: 0 };
  let segments: PathSegment[] = [];
  let previousCubic: Point2D | null = null;
  let previousQuadratic: Point2D | null = null;

  const isCommand = (token: string) => /^[a-zA-Z]$/.test(token);
  const read = (): number | null => {
    if (index >= tokens.length || isCommand(tokens[index]!)) return null;
    const value = Number(tokens[index++]);
    return Number.isFinite(value) ? value : null;
  };
  const finish = (closed: boolean) => {
    if (segments.length >= 2) subpaths.push({ segments, closed });
    segments = [];
    previousCubic = null;
    previousQuadratic = null;
  };
  const addLine = (point: Point2D) => {
    segments.push(anchorToSegment(point));
    current = point;
  };
  const addCubic = (control1: Point2D, control2: Point2D, point: Point2D) => {
    const previous = segments[segments.length - 1];
    if (previous) previous.handleOut = control1;
    segments.push({ anchor: point, handleIn: control2, handleOut: null });
    current = point;
    previousCubic = control2;
    previousQuadratic = null;
  };

  while (index < tokens.length) {
    if (isCommand(tokens[index]!)) command = tokens[index++]!;
    if (!command) break;
    const relative = command === command.toLowerCase();
    const upper = command.toUpperCase();
    if (upper === 'Z') {
      current = { ...start };
      finish(true);
      command = '';
      previousCommand = 'Z';
      continue;
    }
    if (upper === 'M') {
      const x = read(); const y = read();
      if (x === null || y === null) break;
      finish(false);
      current = { x: relative ? current.x + x : x, y: relative ? current.y + y : y };
      start = { ...current };
      segments = [anchorToSegment(current)];
      command = relative ? 'l' : 'L';
      previousCommand = 'M';
      continue;
    }
    if (segments.length === 0) { command = ''; continue; }
    if (upper === 'L') {
      const x = read(); const y = read();
      if (x === null || y === null) { command = ''; continue; }
      addLine({ x: relative ? current.x + x : x, y: relative ? current.y + y : y });
    } else if (upper === 'H') {
      const x = read(); if (x === null) { command = ''; continue; }
      addLine({ x: relative ? current.x + x : x, y: current.y });
    } else if (upper === 'V') {
      const y = read(); if (y === null) { command = ''; continue; }
      addLine({ x: current.x, y: relative ? current.y + y : y });
    } else if (upper === 'C') {
      const x1 = read(); const y1 = read(); const x2 = read(); const y2 = read(); const x = read(); const y = read();
      if ([x1, y1, x2, y2, x, y].some((value) => value === null)) { command = ''; continue; }
      addCubic(
        { x: relative ? current.x + x1! : x1!, y: relative ? current.y + y1! : y1! },
        { x: relative ? current.x + x2! : x2!, y: relative ? current.y + y2! : y2! },
        { x: relative ? current.x + x! : x!, y: relative ? current.y + y! : y! },
      );
    } else if (upper === 'S') {
      const x2 = read(); const y2 = read(); const x = read(); const y = read();
      if ([x2, y2, x, y].some((value) => value === null)) { command = ''; continue; }
      // Assertion resets TS flow narrowing: assignments made inside the
      // addCubic/finish closures above are invisible to control-flow analysis.
      const prevCubic = previousCubic as Point2D | null;
      const control1 = (previousCommand === 'C' || previousCommand === 'S') && prevCubic
        ? { x: 2 * current.x - prevCubic.x, y: 2 * current.y - prevCubic.y } : { ...current };
      addCubic(
        control1,
        { x: relative ? current.x + x2! : x2!, y: relative ? current.y + y2! : y2! },
        { x: relative ? current.x + x! : x!, y: relative ? current.y + y! : y! },
      );
    } else if (upper === 'Q' || upper === 'T') {
      const prevQuad = previousQuadratic as Point2D | null;
      const control: Point2D | null = upper === 'Q' ? (() => {
        const x = read(); const y = read();
        return x === null || y === null ? null : { x: relative ? current.x + x : x, y: relative ? current.y + y : y };
      })() : ((previousCommand === 'Q' || previousCommand === 'T') && prevQuad
        ? { x: 2 * current.x - prevQuad.x, y: 2 * current.y - prevQuad.y } : { ...current });
      const x = read(); const y = read();
      if (!control || x === null || y === null) { command = ''; continue; }
      const end = { x: relative ? current.x + x : x, y: relative ? current.y + y : y };
      const c1 = { x: current.x + (2 / 3) * (control.x - current.x), y: current.y + (2 / 3) * (control.y - current.y) };
      const c2 = { x: end.x + (2 / 3) * (control.x - end.x), y: end.y + (2 / 3) * (control.y - end.y) };
      addCubic(c1, c2, end);
      previousQuadratic = control;
      previousCubic = null;
    } else if (upper === 'A') {
      const rx = read(); const ry = read(); const rotation = read(); const largeArc = read(); const sweep = read(); const x = read(); const y = read();
      if ([rx, ry, rotation, largeArc, sweep, x, y].some((value) => value === null)) { command = ''; continue; }
      const end = { x: relative ? current.x + x! : x!, y: relative ? current.y + y! : y! };
      for (const arc of arcToCubics(current, end, Math.abs(rx!), Math.abs(ry!), rotation!, largeArc! !== 0, sweep! !== 0)) addCubic(arc.control1, arc.control2, arc.end);
    } else {
      command = '';
    }
    previousCommand = upper;
  }
  finish(false);
  return subpaths;
}

function arcToCubics(start: Point2D, end: Point2D, rx: number, ry: number, rotation: number, largeArc: boolean, sweep: boolean): Array<{ control1: Point2D; control2: Point2D; end: Point2D }> {
  if (rx === 0 || ry === 0 || (Math.abs(start.x - end.x) < 1e-8 && Math.abs(start.y - end.y) < 1e-8)) return [];
  const phi = (rotation * Math.PI) / 180;
  const cosPhi = Math.cos(phi); const sinPhi = Math.sin(phi);
  const dx = (start.x - end.x) / 2; const dy = (start.y - end.y) / 2;
  const x1p = cosPhi * dx + sinPhi * dy; const y1p = -sinPhi * dx + cosPhi * dy;
  const scale = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (scale > 1) { const factor = Math.sqrt(scale); rx *= factor; ry *= factor; }
  const sign = largeArc === sweep ? -1 : 1;
  const numerator = Math.max(0, (rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p) / (rx * rx * y1p * y1p + ry * ry * x1p * x1p || 1));
  const coef = sign * Math.sqrt(numerator);
  const cxp = coef * ((rx * y1p) / ry);
  const cyp = coef * (-(ry * x1p) / rx);
  const cx = cosPhi * cxp - sinPhi * cyp + (start.x + end.x) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (start.y + end.y) / 2;
  const vectorAngle = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const ux = (x1p - cxp) / rx; const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx; const vy = (-y1p - cyp) / ry;
  let theta = vectorAngle(1, 0, ux, uy);
  let delta = vectorAngle(ux, uy, vx, vy);
  if (!sweep && delta > 0) delta -= Math.PI * 2;
  if (sweep && delta < 0) delta += Math.PI * 2;
  const count = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2)));
  delta /= count;
  const result: Array<{ control1: Point2D; control2: Point2D; end: Point2D }> = [];
  for (let i = 0; i < count; i++) {
    const nextTheta = theta + delta;
    const alpha = (4 / 3) * Math.tan((nextTheta - theta) / 4);
    const p0 = { x: rx * Math.cos(theta), y: ry * Math.sin(theta) };
    const p3 = { x: rx * Math.cos(nextTheta), y: ry * Math.sin(nextTheta) };
    const p1 = { x: p0.x - alpha * rx * Math.sin(theta), y: p0.y + alpha * ry * Math.cos(theta) };
    const p2 = { x: p3.x + alpha * rx * -Math.sin(nextTheta), y: p3.y + alpha * ry * Math.cos(nextTheta) };
    const unrotate = (point: Point2D): Point2D => ({ x: cosPhi * point.x - sinPhi * point.y + cx, y: sinPhi * point.x + cosPhi * point.y + cy });
    result.push({ control1: unrotate(p1), control2: unrotate(p2), end: unrotate(p3) });
    theta = nextTheta;
  }
  return result;
}

interface DxfEntity {
  type: string;
  values: Array<{ code: number; value: string }>;
}

function parseDxfArtwork(source: string, layerId: string): CanvasShape[] {
  const pairs = source.replace(/^\uFEFF/, '').split(/\r?\n/);
  const entities: DxfEntity[] = [];
  let current: DxfEntity | null = null;

  for (let index = 0; index + 1 < pairs.length; index += 2) {
    const code = Number.parseInt(pairs[index]!.trim(), 10);
    const value = pairs[index + 1]!.trim();
    if (!Number.isFinite(code)) continue;

    if (code === 0) {
      if (current) entities.push(current);
      current = { type: value.toUpperCase(), values: [] };
    } else if (current) {
      current.values.push({ code, value });
    }
  }
  if (current) entities.push(current);

  const shapes: CanvasShape[] = [];
  for (const entity of entities) {
    if (entity.type === 'LINE') {
      const start = pointFromValues(entity.values, 10, 20);
      const end = pointFromValues(entity.values, 11, 21);
      if (start && end) shapes.push(createLineShape(start, end, layerId, importStroke, importStrokeWidth));
      continue;
    }

    if (entity.type === 'CIRCLE') {
      const center = pointFromValues(entity.values, 10, 20);
      const radius = numberFromValues(entity.values, 40);
      if (center && radius && radius > 0) {
        shapes.push(createEllipseShape(
          { x: center.x - radius, y: center.y - radius },
          { x: center.x + radius, y: center.y + radius },
          layerId, importStroke, 'transparent', importStrokeWidth,
        ));
      }
      continue;
    }

    if (entity.type === 'LWPOLYLINE') {
      const vertices = polylineVertices(entity.values);
      if (vertices.length >= 2) {
        const closed = ((numberFromValues(entity.values, 70) ?? 0) & 1) === 1;
        shapes.push(createPathShape(vertices.map(anchorToSegment), closed, layerId, importStroke, 'transparent', importStrokeWidth));
      }
    }
  }

  return shapes;
}

function numberFromValues(values: DxfEntity['values'], code: number): number | null {
  const value = values.find((item) => item.code === code)?.value;
  if (value === undefined) return null;
  const number = Number.parseFloat(value);
  return Number.isFinite(number) ? number : null;
}

function pointFromValues(values: DxfEntity['values'], xCode: number, yCode: number): Point2D | null {
  const x = numberFromValues(values, xCode);
  const y = numberFromValues(values, yCode);
  return x === null || y === null ? null : { x, y };
}

function polylineVertices(values: DxfEntity['values']): Point2D[] {
  const vertices: Point2D[] = [];
  let x: number | null = null;
  for (const item of values) {
    if (item.code === 10) x = Number.parseFloat(item.value);
    if (item.code === 20 && x !== null) {
      const y = Number.parseFloat(item.value);
      if (Number.isFinite(x) && Number.isFinite(y)) vertices.push({ x, y });
      x = null;
    }
  }
  return vertices;
}

function anchorToSegment(anchor: Point2D): PathSegment {
  return { anchor, handleIn: null, handleOut: null };
}

/**
 * Transform compound-path subpaths (outer contour + inner counter holes for
 * letters like B, e, a, P, R, A) together with the rest of the shape.
 * Without this, holes stay behind in raw SVG units while the primary
 * contour is moved/scaled — letters render solid after placement.
 */
function transformSubpaths(
  subpaths: Subpath[],
  scale: number,
  offsetX: number,
  offsetY: number,
): Subpath[] {
  return subpaths.map((subpath) => ({
    closed: subpath.closed,
    segments: subpath.segments.map((segment) => ({
      anchor:    { x: segment.anchor.x    * scale + offsetX, y: segment.anchor.y    * scale + offsetY },
      handleIn:  segment.handleIn  && { x: segment.handleIn.x  * scale + offsetX, y: segment.handleIn.y  * scale + offsetY },
      handleOut: segment.handleOut && { x: segment.handleOut.x * scale + offsetX, y: segment.handleOut.y * scale + offsetY },
    })),
  }));
}

/**
 * Centre already-scaled vector shapes on the artboard.
 * Shapes come in at their true physical size (in px).
 * We only translate so the group bounding box is centred — no scaling.
 */
function scalePlacedShapes(
  shapes: CanvasShape[],
  scale: number,
  artboardW: number,
  artboardH: number,
  finalW: number,
  finalH: number,
): CanvasShape[] {
  // Compute bounding box of the incoming shapes (already in px)
  const minX = Math.min(...shapes.map((s) => s.x));
  const minY = Math.min(...shapes.map((s) => s.y));
  const maxX = Math.max(...shapes.map((s) => s.x + s.width));
  const maxY = Math.max(...shapes.map((s) => s.y + s.height));
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const _rawW = maxX - minX || 1;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const _rawH = maxY - minY || 1;

  // If artwork is larger than artboard, scale it down uniformly
  const offsetX = (artboardW - finalW) / 2 - minX * scale;
  const offsetY = (artboardH - finalH) / 2 - minY * scale;

  return shapes.map((shape) => ({
    ...shape,
    x: shape.x * scale + offsetX,
    y: shape.y * scale + offsetY,
    width:  shape.width  * scale,
    height: shape.height * scale,
    strokeWidth: shape.strokeWidth * scale,
    fontSize: shape.fontSize * scale,
    points: shape.points.map((p) => ({ x: p.x * scale + offsetX, y: p.y * scale + offsetY })),
    pathSegments: shape.pathSegments.map((seg) => ({
      anchor:    { x: seg.anchor.x    * scale + offsetX, y: seg.anchor.y    * scale + offsetY },
      handleIn:  seg.handleIn  && { x: seg.handleIn.x  * scale + offsetX, y: seg.handleIn.y  * scale + offsetY },
      handleOut: seg.handleOut && { x: seg.handleOut.x * scale + offsetX, y: seg.handleOut.y * scale + offsetY },
    })),
    subpaths: shape.subpaths ? transformSubpaths(shape.subpaths, scale, offsetX, offsetY) : undefined,
  }));
}

/**
 * Place DXF shapes at their real physical size.
 * DXF model space is typically millimetres (INSUNITS=4).
 * Convert: 1 DXF mm = PX_PER_MM CSS pixels.
 */
function placeDxfPhysically(shapes: CanvasShape[], options: PlacementOptions): CanvasShape[] {
  // Raw DXF units → CSS pixels
  const rawShapes = shapes.map((shape) => ({
    ...shape,
    x: shape.x * PX_PER_MM,
    y: shape.y * PX_PER_MM,
    width:  shape.width  * PX_PER_MM,
    height: shape.height * PX_PER_MM,
    strokeWidth: Math.max(shape.strokeWidth * PX_PER_MM, 0.5),
    points: shape.points.map((p) => ({ x: p.x * PX_PER_MM, y: p.y * PX_PER_MM })),
    pathSegments: shape.pathSegments.map((seg) => ({
      anchor:    { x: seg.anchor.x    * PX_PER_MM, y: seg.anchor.y    * PX_PER_MM },
      handleIn:  seg.handleIn  && { x: seg.handleIn.x  * PX_PER_MM, y: seg.handleIn.y  * PX_PER_MM },
      handleOut: seg.handleOut && { x: seg.handleOut.x * PX_PER_MM, y: seg.handleOut.y * PX_PER_MM },
    })),
    subpaths: shape.subpaths ? transformSubpaths(shape.subpaths, PX_PER_MM, 0, 0) : undefined,
  }));

  // Compute bounding box after unit conversion
  const minX = Math.min(...rawShapes.map((s) => s.x));
  const minY = Math.min(...rawShapes.map((s) => s.y));
  const maxX = Math.max(...rawShapes.map((s) => s.x + s.width));
  const maxY = Math.max(...rawShapes.map((s) => s.y + s.height));
  const dxfW = maxX - minX;
  const dxfH = maxY - minY;

  // Clamp if too large for artboard
  const { scale } = clampToArtboard(dxfW, dxfH, options.artboardWidth, options.artboardHeight);
  const centredW  = dxfW * scale;
  const centredH  = dxfH * scale;
  const offsetX   = (options.artboardWidth  - centredW) / 2 - minX * scale;
  const offsetY   = (options.artboardHeight - centredH) / 2 - minY * scale;

  return rawShapes.map((shape) => ({
    ...shape,
    x: shape.x * scale + offsetX,
    y: shape.y * scale + offsetY,
    width:  shape.width  * scale,
    height: shape.height * scale,
    strokeWidth: shape.strokeWidth * scale,
    points: shape.points.map((p) => ({ x: p.x * scale + offsetX, y: p.y * scale + offsetY })),
    pathSegments: shape.pathSegments.map((seg) => ({
      anchor:    { x: seg.anchor.x    * scale + offsetX, y: seg.anchor.y    * scale + offsetY },
      handleIn:  seg.handleIn  && { x: seg.handleIn.x  * scale + offsetX, y: seg.handleIn.y  * scale + offsetY },
      handleOut: seg.handleOut && { x: seg.handleOut.x * scale + offsetX, y: seg.handleOut.y * scale + offsetY },
    })),
    subpaths: shape.subpaths ? transformSubpaths(shape.subpaths, scale, offsetX, offsetY) : undefined,
  }));
}

