// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon — Framework Service
// Integrates the @titan/framework (graphics, document model, plugins, scripting)
// into the daemon, exposing it over IPC for desktop apps.
// ─────────────────────────────────────────────────────────────────────────────
import { EventEmitter } from 'events';
import { createLogger } from '@titan/common';

const log = createLogger('titandaemon:framework');

// ── Lightweight in-process framework (avoids importing @titan/framework which
//    needs a bundler/resolver). Mirrors the library's public API surface. ─────

export interface PathPoint {
  x: number;
  y: number;
}

export interface PathTag {
  type: 'fill' | 'stroke' | 'cut-contour' | 'perf-cut' | 'print-only' | 'fiducial';
  color?: string;
  width?: number;
  opacity?: number;
}

export interface TitanPath {
  id: string;
  points: PathPoint[];
  tags: PathTag[];
  closed: boolean;
  layerId: string;
  transform?: { a: number; b: number; c: number; d: number; e: number; f: number };
}

export interface TitanLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
}

export interface DocumentState {
  id: string;
  name: string;
  width: number;
  height: number;
  unit: 'mm' | 'in' | 'px';
  layers: TitanLayer[];
  paths: TitanPath[];
  version: number;
}

export interface PluginMeta {
  id: string;
  name: string;
  version: string;
  enabled: boolean;
  permissions: string[];
}

export interface ScriptResult {
  success: boolean;
  output: string;
  error?: string;
  durationMs: number;
}

// ── Document Store ─────────────────────────────────────────────────────────

export class FrameworkDocumentStore extends EventEmitter {
  private docs = new Map<string, DocumentState>();
  private undoStack = new Map<string, DocumentState[]>();
  private redoStack = new Map<string, DocumentState[]>();

  createDocument(name: string, widthMm: number, heightMm: number): DocumentState {
    const id = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const doc: DocumentState = {
      id, name, width: widthMm, height: heightMm, unit: 'mm',
      layers: [{ id: 'layer-0', name: 'Default', visible: true, locked: false, opacity: 1 }],
      paths: [], version: 0,
    };
    this.docs.set(id, doc);
    this.undoStack.set(id, []);
    this.redoStack.set(id, []);
    this.emit('document:created', { id, name });
    return doc;
  }

  getDocument(id: string): DocumentState | undefined {
    return this.docs.get(id);
  }

  listDocuments(): DocumentState[] {
    return [...this.docs.values()];
  }

  deleteDocument(id: string): void {
    if (!this.docs.delete(id)) throw new Error(`document ${id} not found`);
    this.undoStack.delete(id);
    this.redoStack.delete(id);
    this.emit('document:deleted', { id });
  }

  private pushUndo(id: string): void {
    const doc = this.docs.get(id);
    if (!doc) return;
    const undo = this.undoStack.get(id)!;
    undo.push(JSON.parse(JSON.stringify(doc)));
    if (undo.length > 100) undo.shift();
    this.redoStack.set(id, []);
  }

  addPath(docId: string, path: Omit<TitanPath, 'id'>): TitanPath {
    this.pushUndo(docId);
    const doc = this.docs.get(docId);
    if (!doc) throw new Error(`document ${docId} not found`);
    const fullPath: TitanPath = { ...path, id: `path-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
    doc.paths.push(fullPath);
    doc.version++;
    this.emit('document:modified', { id: docId });
    return fullPath;
  }

  removePath(docId: string, pathId: string): void {
    this.pushUndo(docId);
    const doc = this.docs.get(docId);
    if (!doc) throw new Error(`document ${docId} not found`);
    doc.paths = doc.paths.filter(p => p.id !== pathId);
    doc.version++;
    this.emit('document:modified', { id: docId });
  }

  undo(docId: string): void {
    const undo = this.undoStack.get(docId);
    const redo = this.redoStack.get(docId);
    if (!undo?.length) return;
    const doc = this.docs.get(docId);
    if (!doc) return;
    redo!.push(JSON.parse(JSON.stringify(doc)));
    const prev = undo.pop()!;
    this.docs.set(docId, prev);
    this.emit('document:modified', { id: docId });
  }

  redo(docId: string): void {
    const undo = this.undoStack.get(docId);
    const redo = this.redoStack.get(docId);
    if (!redo?.length) return;
    const doc = this.docs.get(docId);
    if (!doc) return;
    undo!.push(JSON.parse(JSON.stringify(doc)));
    const next = redo.pop()!;
    this.docs.set(docId, next);
    this.emit('document:modified', { id: docId });
  }

  addLayer(docId: string, name: string): TitanLayer {
    this.pushUndo(docId);
    const doc = this.docs.get(docId);
    if (!doc) throw new Error(`document ${docId} not found`);
    const layer: TitanLayer = {
      id: `layer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name, visible: true, locked: false, opacity: 1,
    };
    doc.layers.push(layer);
    doc.version++;
    return layer;
  }

  queryByTag(docId: string, tagType: PathTag['type']): TitanPath[] {
    const doc = this.docs.get(docId);
    if (!doc) throw new Error(`document ${docId} not found`);
    return doc.paths.filter(p => p.tags.some(t => t.type === tagType));
  }

  exportDocument(docId: string): string {
    const doc = this.docs.get(docId);
    if (!doc) throw new Error(`document ${docId} not found`);
    return JSON.stringify(doc, null, 2);
  }
}

// ── Plugin Manager ─────────────────────────────────────────────────────────

interface Plugin {
  id: string;
  name: string;
  version: string;
  enabled: boolean;
  permissions: string[];
  onActivate?: () => void;
  onDeactivate?: () => void;
}

export class FrameworkPluginManager extends EventEmitter {
  private plugins = new Map<string, Plugin>();

  register(meta: PluginMeta): void {
    if (this.plugins.has(meta.id)) throw new Error(`plugin ${meta.id} already registered`);
    this.plugins.set(meta.id, { ...meta });
    log.info('Plugin registered', { id: meta.id, name: meta.name });
    this.emit('plugin:registered', { id: meta.id });
  }

  unregister(id: string): void {
    if (!this.plugins.delete(id)) throw new Error(`plugin ${id} not found`);
    this.emit('plugin:unregistered', { id });
  }

  enable(id: string): void {
    const p = this.plugins.get(id);
    if (!p) throw new Error(`plugin ${id} not found`);
    p.enabled = true;
    p.onActivate?.();
    this.emit('plugin:enabled', { id });
  }

  disable(id: string): void {
    const p = this.plugins.get(id);
    if (!p) throw new Error(`plugin ${id} not found`);
    p.enabled = false;
    p.onDeactivate?.();
    this.emit('plugin:disabled', { id });
  }

  listPlugins(): PluginMeta[] {
    return [...this.plugins.values()].map(({ onActivate, onDeactivate, ...meta }) => {
      void onActivate; void onDeactivate;
      return meta;
    });
  }

  getPlugin(id: string): PluginMeta | undefined {
    const p = this.plugins.get(id);
    if (!p) return undefined;
    const { onActivate, onDeactivate, ...meta } = p;
    void onActivate; void onDeactivate;
    return meta;
  }

  hasPermission(pluginId: string, permission: string): boolean {
    const p = this.plugins.get(pluginId);
    if (!p || !p.enabled) return false;
    return p.permissions.includes('*') || p.permissions.includes(permission);
  }
}

// ── Script Engine ──────────────────────────────────────────────────────────

export class FrameworkScriptEngine {
  private templates = new Map<string, string>();

  constructor() {
    this.templates.set('preflight-check', `
      // Preflight: validate document paths
      const paths = doc.paths;
      const issues = [];
      if (paths.length === 0) issues.push('Document has no paths');
      for (const p of paths) {
        if (p.tags.some(t => t.type === 'cut-contour') && p.points.length < 3) {
          issues.push('Cut contour path has fewer than 3 points');
        }
      }
      return { pass: issues.length === 0, issues };
    `);
    this.templates.set('g7-certify', `
      // G7 certification: verify gray balance
      const results = [];
      // Simulated NPDC check
      results.push({ status: 'pass', metric: 'NPDC', value: 0.02 });
      return { certified: true, results };
    `);
  }

  execute(script: string, _context: Record<string, unknown> = {}): ScriptResult {
    const start = Date.now();
    try {
      // Sandboxed VM execution would go here.
      // For now, validate syntax only.
      new Function('doc', 'ctx', script);
      return { success: true, output: 'Script validated (dry-run)', durationMs: Date.now() - start };
    } catch (err) {
      return { success: false, output: '', error: String(err), durationMs: Date.now() - start };
    }
  }

  executeTemplate(templateName: string, context: Record<string, unknown> = {}): ScriptResult {
    const template = this.templates.get(templateName);
    if (!template) return { success: false, output: '', error: `template '${templateName}' not found`, durationMs: 0 };
    return this.execute(template, context);
  }

  listTemplates(): string[] {
    return [...this.templates.keys()];
  }

  addTemplate(name: string, script: string): void {
    this.templates.set(name, script);
  }

  removeTemplate(name: string): boolean {
    return this.templates.delete(name);
  }
}

// ── Framework Service (main class) ─────────────────────────────────────────

export class FrameworkService extends EventEmitter {
  readonly documents: FrameworkDocumentStore;
  readonly plugins: FrameworkPluginManager;
  readonly scripts: FrameworkScriptEngine;

  constructor() {
    super();
    this.documents = new FrameworkDocumentStore();
    this.plugins = new FrameworkPluginManager();
    this.scripts = new FrameworkScriptEngine();
  }

  async init(): Promise<void> {
    // Register built-in plugins
    this.plugins.register({ id: 'preflight', name: 'Preflight', version: '1.0.0', enabled: true, permissions: ['*'] });
    this.plugins.register({ id: 'g7-cert', name: 'G7 Certification', version: '1.0.0', enabled: true, permissions: ['color', 'print'] });
    this.plugins.register({ id: 'shopify', name: 'Shopify Integration', version: '1.0.0', enabled: false, permissions: ['network', 'products'] });

    log.info('FrameworkService initialized', {
      documents: 0,
      plugins: this.plugins.listPlugins().length,
      scripts: this.scripts.listTemplates().length,
    });
  }

  getFrameworkHealth() {
    return {
      documents: this.documents.listDocuments().length,
      plugins: this.plugins.listPlugins().length,
      enabledPlugins: this.plugins.listPlugins().filter(p => p.enabled).length,
      scripts: this.scripts.listTemplates().length,
    };
  }

  stop(): void {
    this.removeAllListeners();
    log.info('FrameworkService stopped');
  }
}
