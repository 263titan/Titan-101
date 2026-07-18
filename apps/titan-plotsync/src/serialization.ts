// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

import type { TitanDocument, DocumentAction } from './types';

// ── Serialization for IPC (strip functions from DocumentAction) ───────────

export function serializeDocument(doc: TitanDocument): Record<string, unknown> {
  return {
    id: doc.id,
    name: doc.name,
    filePath: doc.filePath,
    width: doc.width,
    height: doc.height,
    units: doc.units,
    dpi: doc.dpi,
    layers: doc.layers,
    guides: doc.guides,
    rulers: doc.rulers,
    zoom: doc.zoom,
    panX: doc.panX,
    panY: doc.panY,
    undoStackLength: doc.undoStack.length,
    redoStackLength: doc.redoStack.length,
    savedAt: doc.savedAt,
    modifiedAt: doc.modifiedAt,
  };
}

export function serializeUndoEntry(entry: DocumentAction): { type: string; description: string; timestamp: string } {
  return { type: entry.type, description: entry.description, timestamp: entry.timestamp };
}
