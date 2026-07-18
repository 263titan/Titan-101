// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — ToolEngine
// Central runtime for tool selection, shortcuts, and engine dispatch.
// ─────────────────────────────────────────────────────────────────────────────

import { TOOL_FAMILIES, getDefaultTool, getShortcutMap } from './tool-registry.js';
import type { ToolFamily, ToolDef, ToolState, EngineId } from './types.js';

type Listener = (state: ToolState) => void;

export class ToolEngine {
  private state: ToolState;
  private listeners: Set<Listener> = new Set();
  private shortcutMap: Record<string, string>;
  private keyHandler?: (e: KeyboardEvent) => void;

  constructor() {
    const def = getDefaultTool();
    this.state = {
      activeFamilyId: def.family.id,
      activeToolId: def.tool.id,
      activeShortcut: null,
      isDragging: false,
      isModal: false,
    };
    this.shortcutMap = getShortcutMap();
  }

  // ── State ───────────────────────────────────────────────────────────────

  getState(): ToolState {
    return { ...this.state };
  }

  getActiveFamily(): ToolFamily {
    return TOOL_FAMILIES.find((f) => f.id === this.state.activeFamilyId) ?? TOOL_FAMILIES[0]!;
  }

  getActiveTool(): ToolDef {
    const family = this.getActiveFamily();
    return family.tools.find((t) => t.id === this.state.activeToolId) ?? family.tools[0]!;
  }

  getActiveEngine(): EngineId {
    return this.getActiveTool().engine;
  }

  // ── Selection ───────────────────────────────────────────────────────────

  selectTool(toolId: string): void {
    const found = findTool(toolId);
    if (!found) return;
    this.state = {
      ...this.state,
      activeFamilyId: found.family.id,
      activeToolId: found.tool.id,
      activeShortcut: found.tool.shortcut || null,
    };
    this.emit();
  }

  selectFamily(familyId: string): void {
    const family = TOOL_FAMILIES.find((f) => f.id === familyId);
    if (!family) return;
    this.selectTool(family.defaultToolId);
  }

  setDragging(v: boolean): void {
    this.state = { ...this.state, isDragging: v };
    this.emit();
  }

  setModal(v: boolean): void {
    this.state = { ...this.state, isModal: v };
    this.emit();
  }

  // ── Keyboard ────────────────────────────────────────────────────────────

  bindKeyboard(target: Window = window): void {
    this.unbindKeyboard();
    this.keyHandler = (e: KeyboardEvent) => {
      if (this.state.isModal) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      const key = this.normalizeKey(e);
      const toolId = this.shortcutMap[key];
      if (toolId) {
        e.preventDefault();
        this.selectTool(toolId);
      }
    };
    target.addEventListener('keydown', this.keyHandler);
  }

  unbindKeyboard(target: Window = window): void {
    if (this.keyHandler) {
      target.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = undefined;
    }
  }

  private normalizeKey(e: KeyboardEvent): string {
    const parts: string[] = [];
    if (e.ctrlKey) parts.push('ctrl');
    if (e.altKey) parts.push('alt');
    if (e.shiftKey) parts.push('shift');
    if (e.metaKey) parts.push('meta');
    const key = e.key.toLowerCase();
    if (!['control', 'alt', 'shift', 'meta'].includes(key)) parts.push(key);
    return parts.join('+');
  }

  // ── Engine Dispatch ─────────────────────────────────────────────────────

  /** Returns the engine method name for the current tool */
  getEngineMethod(): string | undefined {
    return this.getActiveTool().engineMethod;
  }

  /** Check if a specific engine is currently active */
  isEngineActive(engineId: EngineId): boolean {
    return this.getActiveTool().engine === engineId;
  }

  // ── Pub/Sub ─────────────────────────────────────────────────────────────

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    const s = this.getState();
    for (const fn of this.listeners) fn(s);
  }

  // ── Families getter (for UI rendering) ──────────────────────────────────

  getFamilies(): ToolFamily[] {
    return TOOL_FAMILIES;
  }

  getFamilyById(id: string): ToolFamily | undefined {
    return TOOL_FAMILIES.find((f) => f.id === id);
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function findTool(toolId: string): { family: ToolFamily; tool: ToolDef } | null {
  for (const family of TOOL_FAMILIES) {
    const tool = family.tools.find((t) => t.id === toolId);
    if (tool) return { family, tool };
  }
  return null;
}

/** Singleton instance for the app */
let _instance: ToolEngine | null = null;

export function getToolEngine(): ToolEngine {
  if (!_instance) _instance = new ToolEngine();
  return _instance;
}
