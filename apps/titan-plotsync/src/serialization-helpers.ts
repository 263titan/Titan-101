// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

import type { TitanDocument } from './types';

// ═══════════════════════════════════════════════════════════════════════════
// Serialization Helpers
// ═══════════════════════════════════════════════════════════════════════════

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function serializeDocumentToSVG(doc: TitanDocument): string {
  const parts: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${doc.width}${doc.units}" height="${doc.height}${doc.units}" viewBox="0 0 ${doc.width} ${doc.height}">`,
    `  <title>${escapeXml(doc.name)}</title>`,
  ];

  for (const layer of doc.layers) {
    if (!layer.visible) continue;
    parts.push(`  <g id="${layer.id}" opacity="${layer.opacity}" data-print="${layer.printLayer}" data-cut="${layer.cutLayer}">`);

    for (const obj of layer.objects) {
      const fill = obj.fill ?? 'none';
      const stroke = obj.stroke ?? 'none';
      const strokeW = obj.strokeWidth;
      const opacity = obj.opacity;
      const transform = obj.rotation !== 0
        ? ` transform="rotate(${obj.rotation} ${obj.x + obj.width / 2} ${obj.y + obj.height / 2})"`
        : '';

      switch (obj.type) {
        case 'rect':
          parts.push(`    <rect x="${obj.x}" y="${obj.y}" width="${obj.width}" height="${obj.height}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" opacity="${opacity}"${transform}/>`);
          break;
        case 'ellipse':
          parts.push(`    <ellipse cx="${obj.x + obj.width / 2}" cy="${obj.y + obj.height / 2}" rx="${obj.width / 2}" ry="${obj.height / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" opacity="${opacity}"${transform}/>`);
          break;
        case 'text':
          parts.push(`    <text x="${obj.x}" y="${obj.y + obj.height}" fill="${fill}" font-size="${obj.height}" opacity="${opacity}"${transform}>${escapeXml((obj.data['text'] as string) ?? '')}</text>`);
          break;
        case 'path':
          parts.push(`    <path d="${(obj.data['d'] as string) ?? ''}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" opacity="${opacity}"${transform}/>`);
          break;
        default:
          parts.push(`    <rect x="${obj.x}" y="${obj.y}" width="${obj.width}" height="${obj.height}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" opacity="${opacity}"${transform}/>`);
          break;
      }
    }

    parts.push('  </g>');
  }

  parts.push('</svg>');
  return parts.join('\n');
}

export function serializeDocumentToHPGL(doc: TitanDocument, format: 'hpgl' | 'gpgl'): string {
  const lines: string[] = [];

  if (format === 'hpgl') {
    lines.push('IN;');
    lines.push(`IP0,0,${Math.round(doc.width * 40)},${Math.round(doc.height * 40)};`);
    lines.push('LT;');

    for (const layer of doc.layers) {
      if (!layer.cutLayer || !layer.visible) continue;
      for (const obj of layer.objects) {
        if (obj.type === 'rect') {
          const x1 = Math.round(obj.x * 40);
          const y1 = Math.round(obj.y * 40);
          const x2 = Math.round((obj.x + obj.width) * 40);
          const y2 = Math.round((obj.y + obj.height) * 40);
          lines.push(`PU${x1},${y1};`);
          lines.push(`PD${x2},${y1},${x2},${y2},${x1},${y2},${x1},${y1};`);
        }
      }
    }

    lines.push('PU;');
    lines.push('DT;');
  } else {
    lines.push('IN;');
    lines.push(`DF;SC0,${Math.round(doc.width)},0,${Math.round(doc.height)};`);

    for (const layer of doc.layers) {
      if (!layer.cutLayer || !layer.visible) continue;
      for (const obj of layer.objects) {
        if (obj.type === 'rect') {
          lines.push(`MA${obj.x.toFixed(2)},${obj.y.toFixed(2)},${(obj.x + obj.width).toFixed(2)},${obj.y.toFixed(2)},${(obj.x + obj.width).toFixed(2)},${(obj.y + obj.height).toFixed(2)},${obj.x.toFixed(2)},${(obj.y + obj.height).toFixed(2)},${obj.x.toFixed(2)},${obj.y.toFixed(2)};`);
        }
      }
    }

    lines.push('PU;');
    lines.push('RT;');
  }

  return lines.join('\n');
}
