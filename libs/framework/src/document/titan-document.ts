// ─────────────────────────────────────────────────────────────────────────────
// TitanFramework — Unified Document Model
// Single in-memory document object shared across Design, RIP, Cut, and Print.
// No export/import — all modules read the same native objects.
// ─────────────────────────────────────────────────────────────────────────────
import { EventEmitter } from 'events';
import { randomUUID } from 'crypto';
import type { GfxPath, GfxImage, GfxTransform, GfxColor, PathTag } from '../graphics/gfx-engine.js';

// ═══════════════════════════════════════════════════════════════════════════════
// Document Types
// ═══════════════════════════════════════════════════════════════════════════════

export type DocumentUnits = 'mm' | 'cm' | 'in' | 'px';

export interface DocumentSettings {
  width: number;
  height: number;
  units: DocumentUnits;
  dpi: number;
  backgroundColor: GfxColor;
  colorProfile: string;
}

export interface DocumentLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  order: number;
  isPrintLayer: boolean;
  isCutLayer: boolean;
  isGuideLayer: boolean;
}

export interface DocumentHistoryEntry {
  id: string;
  type: 'create' | 'modify' | 'delete' | 'reorder' | 'property-change';
  targetId: string;
  targetType: 'path' | 'image' | 'layer' | 'document';
  timestamp: string;
  before?: unknown;
  after?: unknown;
  description: string;
}

export interface DocumentMetadata {
  title: string;
  author: string;
  description: string;
  tags: string[];
  createdAt: string;
  modifiedAt: string;
  version: number;
  software: string;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Document Object
// ═══════════════════════════════════════════════════════════════════════════════

export class TitanDocument extends EventEmitter {
  readonly id: string;
  metadata: DocumentMetadata;
  settings: DocumentSettings;
  layers: DocumentLayer[] = [];
  paths: GfxPath[] = [];
  images: GfxImage[] = [];
  private history: DocumentHistoryEntry[] = [];
  private undoStack: DocumentHistoryEntry[][] = [];
  private redoStack: DocumentHistoryEntry[][] = [];
  private maxHistory = 100;

  constructor(settings?: Partial<DocumentSettings>) {
    super();
    this.id = randomUUID();
    this.settings = {
      width: settings?.width ?? 210,        // A4 mm
      height: settings?.height ?? 297,
      units: settings?.units ?? 'mm',
      dpi: settings?.dpi ?? 300,
      backgroundColor: settings?.backgroundColor ?? { r: 255, g: 255, b: 255, a: 1 },
      colorProfile: settings?.colorProfile ?? 'sRGB',
    };
    this.metadata = {
      title: 'Untitled',
      author: '',
      description: '',
      tags: [],
      createdAt: new Date().toISOString(),
      modifiedAt: new Date().toISOString(),
      version: 1,
      software: 'Titan Production Suite',
    };

    // Default layers
    this.layers = [
      { id: 'print', name: 'Print', visible: true, locked: false, opacity: 1, order: 0, isPrintLayer: true, isCutLayer: false, isGuideLayer: false },
      { id: 'cut', name: 'Cut Contours', visible: true, locked: false, opacity: 1, order: 1, isPrintLayer: false, isCutLayer: true, isGuideLayer: false },
      { id: 'guides', name: 'Guides', visible: true, locked: false, opacity: 0.5, order: 2, isPrintLayer: false, isCutLayer: false, isGuideLayer: true },
    ];
  }

  // ── Path operations ─────────────────────────────────────────────────────
  addPath(path: GfxPath): void {
    this._pushHistory('create', path.id, 'path', 'Added path', null, path);
    this.paths.push(path);
    this._emitChange('path:add', path);
  }

  removePath(pathId: string): boolean {
    const idx = this.paths.findIndex(p => p.id === pathId);
    if (idx < 0) return false;
    const removed = this.paths[idx]!;
    this._pushHistory('delete', pathId, 'path', 'Removed path', removed, null);
    this.paths.splice(idx, 1);
    this._emitChange('path:remove', { id: pathId });
    return true;
  }

  getPath(pathId: string): GfxPath | undefined {
    return this.paths.find(p => p.id === pathId);
  }

  updatePath(pathId: string, updates: Partial<GfxPath>): boolean {
    const path = this.paths.find(p => p.id === pathId);
    if (!path) return false;
    const before = { ...path };
    Object.assign(path, updates);
    this._pushHistory('modify', pathId, 'path', 'Updated path', before, { ...path });
    this._emitChange('path:update', path);
    return true;
  }

  // ── Image operations ────────────────────────────────────────────────────
  addImage(image: GfxImage): void {
    this._pushHistory('create', image.id, 'image', 'Added image', null, image);
    this.images.push(image);
    this._emitChange('image:add', image);
  }

  removeImage(imageId: string): boolean {
    const idx = this.images.findIndex(i => i.id === imageId);
    if (idx < 0) return false;
    const removed = this.images[idx]!;
    this._pushHistory('delete', imageId, 'image', 'Removed image', removed, null);
    this.images.splice(idx, 1);
    this._emitChange('image:remove', { id: imageId });
    return true;
  }

  // ── Layer operations ────────────────────────────────────────────────────
  addLayer(name: string, options: Partial<DocumentLayer> = {}): DocumentLayer {
    const layer: DocumentLayer = {
      id: `layer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      visible: true,
      locked: false,
      opacity: 1,
      order: this.layers.length,
      isPrintLayer: false,
      isCutLayer: false,
      isGuideLayer: false,
      ...options,
    };
    this.layers.push(layer);
    this._emitChange('layer:add', layer);
    return layer;
  }

  removeLayer(layerId: string): boolean {
    const idx = this.layers.findIndex(l => l.id === layerId);
    if (idx < 0 || this.layers.length <= 1) return false;
    this.layers.splice(idx, 1);
    this._emitChange('layer:remove', { id: layerId });
    return true;
  }

  // ── Query methods ──────────────────────────────────────────────────────
  getPathsByTag(tag: PathTag): GfxPath[] {
    return this.paths.filter(p => p.tag === tag && p.visible);
  }

  getCutPaths(): GfxPath[] {
    return this.getPathsByTag('cutcontour');
  }

  getPrintPaths(): GfxPath[] {
    return this.paths.filter(p => p.layer === 'print' && p.visible);
  }

  getVisibleObjects(): Array<GfxPath | GfxImage> {
    return [
      ...this.paths.filter(p => p.visible),
      ...this.images.filter(i => i.visible !== false),
    ].sort((a, b) => {
      const layerA = 'layer' in a ? a.layer : 'default';
      const layerB = 'layer' in b ? b.layer : 'default';
      return layerA.localeCompare(layerB);
    });
  }

  // ── Undo/Redo ──────────────────────────────────────────────────────────
  undo(): boolean {
    const entry = this.history.pop();
    if (!entry) return false;
    this.redoStack.push([entry]);
    this._applyUndo(entry);
    this._emitChange('undo', entry);
    return true;
  }

  redo(): boolean {
    const entry = this.redoStack.pop();
    if (!entry?.length) return false;
    this.history.push(entry[0]!);
    this._applyRedo(entry[0]!);
    this._emitChange('redo', entry[0]);
    return true;
  }

  canUndo(): boolean { return this.history.length > 0; }
  canRedo(): boolean { return this.redoStack.length > 0; }

  // ── Serialization ──────────────────────────────────────────────────────
  toJSON(): string {
    return JSON.stringify({
      metadata: this.metadata,
      settings: this.settings,
      layers: this.layers,
      paths: this.paths,
      images: this.images.map(i => ({
        ...i,
        pixels: Array.from(i.pixels), // Convert TypedArray for JSON
      })),
    }, null, 2);
  }

  static fromJSON(json: string): TitanDocument {
    const data = JSON.parse(json) as {
      settings?: Partial<DocumentSettings>;
      metadata?: DocumentMetadata;
      layers?: DocumentLayer[];
      paths?: GfxPath[];
      images?: Record<string, unknown>[];
    };
    const doc = new TitanDocument(data.settings);
    if (data.metadata) doc.metadata = data.metadata;
    if (data.layers) doc.layers = data.layers;
    if (data.paths) doc.paths = data.paths;
    const imgs = (data.images ?? []).map((i) => ({
      ...i,
      pixels: new Uint8ClampedArray(i['pixels'] as number[]),
    })) as GfxImage[];
    imgs.forEach(img => doc.addImage(img));
    return doc;
  }

  // ── Internal ──────────────────────────────────────────────────────────
  private _pushHistory(type: DocumentHistoryEntry['type'], targetId: string, targetType: DocumentHistoryEntry['targetType'], description: string, before: unknown, after: unknown): void {
    this.undoStack = [];
    const entry: DocumentHistoryEntry = {
      id: randomUUID(),
      type,
      targetId,
      targetType,
      timestamp: new Date().toISOString(),
      before,
      after,
      description,
    };
    this.history.push(entry);
    if (this.history.length > this.maxHistory) {
      this.history.splice(0, this.history.length - this.maxHistory);
    }
    this.metadata.modifiedAt = entry.timestamp;
    this.metadata.version++;
  }

  private _applyUndo(entry: DocumentHistoryEntry): void {
    if (entry.targetType === 'path') {
      if (entry.type === 'create') {
        this.paths = this.paths.filter(p => p.id !== entry.targetId);
      } else if (entry.type === 'delete' && entry.before) {
        this.paths.push(entry.before as GfxPath);
      } else if (entry.type === 'modify' && entry.before) {
        const path = this.paths.find(p => p.id === entry.targetId);
        if (path) Object.assign(path, entry.before);
      }
    }
  }

  private _applyRedo(entry: DocumentHistoryEntry): void {
    if (entry.targetType === 'path') {
      if (entry.type === 'create' && entry.after) {
        this.paths.push(entry.after as GfxPath);
      } else if (entry.type === 'delete') {
        this.paths = this.paths.filter(p => p.id !== entry.targetId);
      } else if (entry.type === 'modify' && entry.after) {
        const path = this.paths.find(p => p.id === entry.targetId);
        if (path) Object.assign(path, entry.after);
      }
    }
  }

  private _emitChange(event: string, data: unknown): void {
    this.emit(event, data);
    this.emit('change', { event, data, version: this.metadata.version });
  }
}
