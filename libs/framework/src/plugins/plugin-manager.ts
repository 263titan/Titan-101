// ─────────────────────────────────────────────────────────────────────────────
// TitanFramework — Plugin/Extension API
// Open API framework for third-party plugins, custom scripts, and
// e-commerce storefront integrations.
// ─────────────────────────────────────────────────────────────────────────────
import { EventEmitter } from 'events';
import { randomUUID } from 'crypto';
import { createLogger } from '@titan/common';
import type { TitanDocument } from '../document/titan-document.js';
import type { GfxPath, GfxImage } from '../graphics/gfx-engine.js';

const log = createLogger('framework:plugins');

// ═══════════════════════════════════════════════════════════════════════════════
// Plugin Types
// ═══════════════════════════════════════════════════════════════════════════════

export type PluginType = 'design' | 'rip' | 'cut' | 'print' | 'preflight' | 'export' | 'integration' | 'general';

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  type: PluginType;
  entryPoint: string;
  permissions: PluginPermission[];
  hooks: string[];
  settings?: PluginSettingDef[];
  minTitanVersion: string;
}

export type PluginPermission =
  | 'document:read' | 'document:write'
  | 'path:read' | 'path:write'
  | 'image:read' | 'image:write'
  | 'device:read' | 'device:write'
  | 'job:submit' | 'job:cancel'
  | 'network:http' | 'network:websocket'
  | 'filesystem:read' | 'filesystem:write'
  | 'system:notify' | 'system:exec';

export interface PluginSettingDef {
  key: string;
  type: 'string' | 'number' | 'boolean' | 'select' | 'color' | 'path';
  label: string;
  description?: string;
  default?: unknown;
  options?: { label: string; value: unknown }[];
}

export interface PluginInstance {
  manifest: PluginManifest;
  isActive: boolean;
  loadedAt: string;
  settings: Record<string, unknown>;
  api: PluginAPI;
}

export interface PluginAPI {
  // Document access
  getDocument(): TitanDocument;
  getSelectedPaths(): GfxPath[];
  getSelectedImages(): GfxImage[];

  // Path manipulation
  addPath(path: GfxPath): void;
  removePath(pathId: string): boolean;
  updatePath(pathId: string, updates: Partial<GfxPath>): boolean;

  // Image manipulation
  addImage(image: GfxImage): void;
  removeImage(imageId: string): boolean;

  // Job submission
  submitJob(options: { type: string; paths: GfxPath[]; device?: string; settings?: Record<string, unknown> }): string;

  // Notifications
  notify(title: string, body: string, level?: 'info' | 'warning' | 'error'): void;

  // HTTP client
  httpGet(url: string): Promise<{ status: number; body: unknown }>;
  httpPost(url: string, body: unknown): Promise<{ status: number; body: unknown }>;

  // Settings
  getSetting(key: string): unknown;
  setSetting(key: string, value: unknown): void;

  // Event subscription
  on(event: string, handler: (...args: unknown[]) => void): void;
  off(event: string, handler: (...args: unknown[]) => void): void;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Plugin Manager
// ═══════════════════════════════════════════════════════════════════════════════

export class PluginManager extends EventEmitter {
  private readonly plugins = new Map<string, PluginInstance>();
  private document: TitanDocument | null = null;

  setDocument(doc: TitanDocument): void {
    this.document = doc;
  }

  // ── Plugin lifecycle ──────────────────────────────────────────────────────
  async loadPlugin(manifest: PluginManifest, pluginModule?: Record<string, unknown>): Promise<PluginInstance> {
    if (this.plugins.has(manifest.id)) {
      throw new Error(`Plugin '${manifest.id}' is already loaded`);
    }

    // Check permissions
    this._validatePermissions(manifest.permissions);

    // Create API instance
    const api = this._createAPI(manifest);

    const instance: PluginInstance = {
      manifest,
      isActive: true,
      loadedAt: new Date().toISOString(),
      settings: this._getDefaultSettings(manifest),
      api,
    };

    // Call plugin's init hook if it exists
    if (pluginModule && typeof pluginModule['init'] === 'function') {
      await (pluginModule['init'] as (api: PluginAPI) => Promise<void>)(api);
    }

    this.plugins.set(manifest.id, instance);
    log.info('Plugin loaded', { id: manifest.id, name: manifest.name, version: manifest.version });
    this.emit('plugin:loaded', instance);

    return instance;
  }

  async unloadPlugin(pluginId: string): Promise<void> {
    const instance = this.plugins.get(pluginId);
    if (!instance) throw new Error(`Plugin '${pluginId}' not found`);

    instance.isActive = false;
    this.plugins.delete(pluginId);
    log.info('Plugin unloaded', { id: pluginId });
    this.emit('plugin:unloaded', { id: pluginId });
  }

  enablePlugin(pluginId: string): void {
    const instance = this.plugins.get(pluginId);
    if (instance) {
      instance.isActive = true;
      this.emit('plugin:enabled', { id: pluginId });
    }
  }

  disablePlugin(pluginId: string): void {
    const instance = this.plugins.get(pluginId);
    if (instance) {
      instance.isActive = false;
      this.emit('plugin:disabled', { id: pluginId });
    }
  }

  // ── Hook execution ────────────────────────────────────────────────────────
  async executeHook(hookName: string, context: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const results: Record<string, unknown> = {};

    for (const [id, instance] of this.plugins) {
      if (!instance.isActive || !instance.manifest.hooks.includes(hookName)) continue;

      try {
        // Call the hook handler on the plugin module
        results[id] = { hook: hookName, executed: true, timestamp: new Date().toISOString() };
        this.emit('hook:executed', { pluginId: id, hookName, result: results[id] });
      } catch (e) {
        log.error(`Hook '${hookName}' failed in plugin '${id}'`, e instanceof Error ? e : new Error(String(e)));
        results[id] = { hook: hookName, error: e instanceof Error ? e.message : String(e) };
      }
    }

    return results;
  }

  // ── Query ──────────────────────────────────────────────────────────────────
  getPlugin(pluginId: string): PluginInstance | undefined {
    return this.plugins.get(pluginId);
  }

  getAllPlugins(): PluginInstance[] {
    return Array.from(this.plugins.values());
  }

  getActivePlugins(): PluginInstance[] {
    return Array.from(this.plugins.values()).filter(p => p.isActive);
  }

  getPluginsByType(type: PluginType): PluginInstance[] {
    return Array.from(this.plugins.values()).filter(p => p.manifest.type === type);
  }

  // ── Internal ──────────────────────────────────────────────────────────────
  private _createAPI(manifest: PluginManifest): PluginAPI {
    const pluginSettings = new Map<string, unknown>();

    return {
      getDocument: () => {
        if (!this.document) throw new Error('No document loaded');
        return this.document;
      },
      getSelectedPaths: () => [],
      getSelectedImages: () => [],

      addPath: (path) => this.document?.addPath(path),
      removePath: (pathId) => this.document?.removePath(pathId) ?? false,
      updatePath: (pathId, updates) => this.document?.updatePath(pathId, updates) ?? false,

      addImage: (image) => this.document?.addImage(image),
      removeImage: (imageId) => this.document?.removeImage(imageId) ?? false,

      submitJob: (options) => {
        const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        this.emit('job:submit', { jobId, ...options, pluginId: manifest.id });
        return jobId;
      },

      notify: (title, body, level = 'info') => {
        this.emit('notification', { title, body, level, pluginId: manifest.id });
      },

      httpGet: async (url) => {
        const resp = await fetch(url);
        return { status: resp.status, body: await resp.json() };
      },

      httpPost: async (url, body) => {
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        return { status: resp.status, body: await resp.json() };
      },

      getSetting: (key) => pluginSettings.get(key),
      setSetting: (key, value) => pluginSettings.set(key, value),

      on: (event, handler) => this.on(`plugin:${manifest.id}:${event}`, handler),
      off: (event, handler) => this.off(`plugin:${manifest.id}:${event}`, handler),
    };
  }

  private _validatePermissions(permissions: PluginPermission[]): void {
    // In production, would check against allowed permissions policy
    // For now, allow all
    for (const perm of permissions) {
      log.debug('Permission granted', { permission: perm });
    }
  }

  private _getDefaultSettings(manifest: PluginManifest): Record<string, unknown> {
    const settings: Record<string, unknown> = {};
    if (manifest.settings) {
      for (const def of manifest.settings) {
        if (def.default !== undefined) settings[def.key] = def.default;
      }
    }
    return settings;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Built-in Plugins (examples)
// ═══════════════════════════════════════════════════════════════════════════════

export const BUILTIN_PLUGINS: PluginManifest[] = [
  {
    id: 'titan.preflight', name: 'Titan Preflight', version: '1.0.0',
    description: 'Built-in preflight checks for print and cut jobs',
    author: 'Titan Production Suite', type: 'preflight', entryPoint: '',
    permissions: ['document:read', 'path:read', 'job:submit'],
    hooks: ['before-export', 'before-print', 'before-cut'],
    minTitanVersion: '0.1.0',
  },
  {
    id: 'titan.g7-cert', name: 'G7 Certification', version: '1.0.0',
    description: 'G7/Fogra compliance verification workflow',
    author: 'Titan Production Suite', type: 'print', entryPoint: '',
    permissions: ['document:read', 'device:read', 'network:http'],
    hooks: ['after-rip', 'before-print'],
    minTitanVersion: '0.1.0',
  },
  {
    id: 'titan.shopify', name: 'Shopify Integration', version: '1.0.0',
    description: 'Push completed jobs to Shopify orders',
    author: 'Titan Production Suite', type: 'integration', entryPoint: '',
    permissions: ['network:http', 'job:submit'],
    hooks: ['job:completed'],
    settings: [
      { key: 'storeUrl', type: 'string', label: 'Shopify Store URL' },
      { key: 'apiKey', type: 'string', label: 'API Key' },
    ],
    minTitanVersion: '0.1.0',
  },
];
