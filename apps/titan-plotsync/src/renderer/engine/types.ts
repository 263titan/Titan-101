// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Tool Engine Types
// All tool definitions are engine-driven, not UI-hardcoded.
// ─────────────────────────────────────────────────────────────────────────────

/** Engine identifier — maps to a Rust/C++ engine in /engines/ */
export type EngineId =
  | 'titangeometry'
  | 'titanboolean'
  | 'titancolor'
  | 'titanoffset'
  | 'titanrippen'
  | 'truepath-engine'
  | 'plotvision-engine'
  | 'none';

/** Tool family groups tools that share a slot in the toolbar */
export interface ToolFamily {
  id: string;
  name: string;
  icon: string;
  engine: EngineId;
  tools: ToolDef[];
  defaultToolId: string;
}

/** Maturity level — controls the dot color and whether tool is interactive */
export type ToolMaturity = 'certified' | 'beta' | 'preview' | 'planned';

/** Individual tool definition */
export interface ToolDef {
  id: string;
  label: string;
  shortcut: string;
  description: string;
  engine: EngineId;
  engineMethod?: string;
  cursor?: string;
  maturity: ToolMaturity;
  /** If true, this tool appears in the vertical tool strip */
  primary?: boolean;
}

/** Runtime tool state (managed by ToolEngine) */
export interface ToolState {
  activeFamilyId: string;
  activeToolId: string;
  activeShortcut: string | null;
  isDragging: boolean;
  isModal: boolean;
}
