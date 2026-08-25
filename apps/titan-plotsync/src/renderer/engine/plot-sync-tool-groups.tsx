// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Toolbar Adapter
// The shared toolbar renders this adapter, while PlotSync keeps the registry as
// the single source of truth for every tool, icon, shortcut, and engine.
// ─────────────────────────────────────────────────────────────────────────────

import type { ToolGroup } from '@titan/ui';
import { TOOL_FAMILIES } from './tool-registry.js';
import { getToolIcon } from './tool-icons.js';
import type { ToolMaturity } from './types.js';

// Only expose tools that have an actual InteractiveCanvas/store implementation.
// Registry entries for future engines remain available to the wider monorepo,
// but are not presented as clickable PlotSync features until wired end-to-end.
const IMPLEMENTED_TOOL_IDS = new Set([
  'pick', 'freehand-pick', 'shape-edit', 'smooth', 'pen', 'add-anchor', 'delete-anchor', 'convert-anchor', 'polyline',
  'line', 'rect', '3point-rect', 'ellipse', '3point-ellipse', 'polygon', 'star', 'complex-star',
  'artistic-text', 'color-picker', 'boolean-union', 'boolean-intersect', 'boolean-subtract', 'boolean-exclude',
  'contour', 'pan', 'zoom',
]);

function toolbarMaturity(maturity: ToolMaturity): 'stable' | 'beta' | 'preview' | 'planned' {
  switch (maturity) {
    case 'certified': return 'stable';
    case 'beta': return 'beta';
    case 'preview': return 'preview';
    case 'planned': return 'planned';
  }
}

/** Every PlotSync tool family, rendered as a compact rail button and flyout. */
export function getFullPlotSyncToolGroups(): ToolGroup[] {
  return TOOL_FAMILIES.map((family) => ({
    id: family.id,
    name: family.name,
    tools: family.tools.filter((tool) => IMPLEMENTED_TOOL_IDS.has(tool.id)).map((tool) => ({
      id: tool.id,
      label: tool.label,
      shortcut: tool.shortcut || undefined,
      icon: getToolIcon(tool.id),
      description: tool.description,
      maturity: toolbarMaturity(tool.maturity),
      engine: tool.engine,
      engineMethod: tool.engineMethod,
      disabled: tool.maturity === 'planned',
    })),
  })).filter((family) => family.tools.length > 0);
}
