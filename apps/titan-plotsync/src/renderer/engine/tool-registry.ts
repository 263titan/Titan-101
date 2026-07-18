// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Tool Registry
// Central source of truth for every tool family and tool.
// The UI reads this; nothing is hardcoded in React.
// ─────────────────────────────────────────────────────────────────────────────

import type { ToolFamily, ToolDef, ToolMaturity } from './types.js';

// ── Maturity shorthand ───────────────────────────────────────────────────────

const C = 'certified' as ToolMaturity;
const B = 'beta'      as ToolMaturity;
const P = 'preview'   as ToolMaturity;
const X = 'planned'   as ToolMaturity;

// ── Individual Tool Definitions ──────────────────────────────────────────────

const SELECTION_TOOLS: ToolDef[] = [
  { id: 'pick',            label: 'Pick',             shortcut: 'V',     description: 'Select objects by clicking or marquee', engine: 'titangeometry', engineMethod: 'selectBounds',    maturity: C, primary: true },
  { id: 'freehand-pick',   label: 'Freehand Pick',    shortcut: 'Y',     description: 'Select objects with freehand lasso',   engine: 'titangeometry', engineMethod: 'selectLasso',     maturity: C },
  { id: 'free-transform',  label: 'Free Transform',   shortcut: 'Alt+F7', description: 'Rotate, scale, skew freely',        engine: 'titangeometry', engineMethod: 'freeTransform',   maturity: C },
];

const SHAPE_TOOLS: ToolDef[] = [
  { id: 'shape-edit',  label: 'Shape',     shortcut: 'F10', description: 'Edit nodes and curves of shapes',     engine: 'titangeometry', engineMethod: 'editNodes',     maturity: C, primary: true },
  { id: 'smooth',      label: 'Smooth',    shortcut: '',    description: 'Smooth rough segments of paths',     engine: 'titangeometry', engineMethod: 'smoothPath',   maturity: C },
  { id: 'smear',       label: 'Smear',     shortcut: '',    description: 'Smear object edges like wet paint',  engine: 'titangeometry', engineMethod: 'smearPath',    maturity: B },
  { id: 'twirl',       label: 'Twirl',     shortcut: '',    description: 'Twirl objects around a center',      engine: 'titangeometry', engineMethod: 'twirlPath',    maturity: B },
  { id: 'attract',     label: 'Attract',   shortcut: '',    description: 'Attract objects toward cursor',      engine: 'titangeometry', engineMethod: 'attractPath',  maturity: B },
  { id: 'repel',       label: 'Repel',     shortcut: '',    description: 'Repel objects away from cursor',     engine: 'titangeometry', engineMethod: 'repelPath',    maturity: B },
  { id: 'roughen',     label: 'Roughen',   shortcut: '',    description: 'Add jagged edges to paths',          engine: 'titangeometry', engineMethod: 'roughenPath',  maturity: B },
];

const CROP_TOOLS: ToolDef[] = [
  { id: 'crop',              label: 'Crop',                shortcut: 'C',  description: 'Crop page or selection',                engine: 'titangeometry', engineMethod: 'crop',                 maturity: C, primary: true },
  { id: 'knife',             label: 'Knife',               shortcut: '',   description: 'Cut objects along a freehand line',     engine: 'titangeometry', engineMethod: 'knife',                maturity: C },
  { id: 'eraser',            label: 'Eraser',              shortcut: 'X',  description: 'Erase parts of objects',                engine: 'titangeometry', engineMethod: 'erase',                maturity: C },
  { id: 'virtual-segment-delete', label: 'Virtual Segment Delete', shortcut: '', description: 'Delete segments between intersections', engine: 'titangeometry', engineMethod: 'deleteSegment', maturity: C },
];

const DRAW_TOOLS: ToolDef[] = [
  { id: 'pen',            label: 'Pen',                  shortcut: 'P',  description: 'Draw precise curves with control points',           engine: 'titangeometry', engineMethod: 'drawPen',           maturity: C, primary: true },
  { id: 'add-anchor',     label: 'Add Anchor Point',     shortcut: '',   description: 'Click a path segment to insert a new node',         engine: 'titangeometry', engineMethod: 'addAnchorPoint',    maturity: C },
  { id: 'delete-anchor',  label: 'Delete Anchor Point',  shortcut: '',   description: 'Click a node to remove it from the path',           engine: 'titangeometry', engineMethod: 'deleteAnchorPoint', maturity: C },
  { id: 'convert-anchor', label: 'Convert Anchor Point',  shortcut: '',   description: 'Click a smooth node to make it sharp, or drag a sharp point to smooth it', engine: 'titangeometry', engineMethod: 'convertAnchorPoint', maturity: C },
  { id: 'bezier',         label: 'Bezier',               shortcut: '',   description: 'Draw Bezier curves point by point',                 engine: 'titangeometry', engineMethod: 'drawBezier',        maturity: C },
  { id: 'b-spline',       label: 'B-Spline',             shortcut: '',   description: 'Draw smooth B-spline curves',                       engine: 'titangeometry', engineMethod: 'drawBSpline',       maturity: B },
  { id: 'polyline',       label: 'Polyline',             shortcut: '',   description: 'Draw connected straight segments',                 engine: 'titangeometry', engineMethod: 'drawPolyline',      maturity: C },
  { id: '3point-curve',   label: '3-Point Curve',        shortcut: '',   description: 'Draw a curve through 3 points',                    engine: 'titangeometry', engineMethod: 'draw3PointCurve',   maturity: C },
  { id: 'line',           label: 'Line',                  shortcut: 'N',  description: 'Draw a straight line',                              engine: 'titangeometry', engineMethod: 'drawLine',          maturity: C },
];

const RECT_TOOLS: ToolDef[] = [
  { id: 'rect',         label: 'Rectangle',          shortcut: 'F6', description: 'Draw rectangles by dragging',            engine: 'titangeometry', engineMethod: 'drawRect',         maturity: C, primary: true },
  { id: '3point-rect',  label: '3-Point Rectangle',  shortcut: '',   description: 'Draw rectangle at an angle',             engine: 'titangeometry', engineMethod: 'draw3PointRect',   maturity: C },
];

const ELLIPSE_TOOLS: ToolDef[] = [
  { id: 'ellipse',       label: 'Ellipse',          shortcut: 'F7', description: 'Draw ellipses and circles',              engine: 'titangeometry', engineMethod: 'drawEllipse',      maturity: C, primary: true },
  { id: '3point-ellipse', label: '3-Point Ellipse', shortcut: '',   description: 'Draw ellipse from 3 points',             engine: 'titangeometry', engineMethod: 'draw3PointEllipse', maturity: C },
];

const POLYGON_TOOLS: ToolDef[] = [
  { id: 'polygon',       label: 'Polygon',          shortcut: '',   description: 'Draw regular polygons',                  engine: 'titangeometry', engineMethod: 'drawPolygon',      maturity: C, primary: true },
  { id: 'star',          label: 'Star',             shortcut: '',   description: 'Draw star shapes',                       engine: 'titangeometry', engineMethod: 'drawStar',         maturity: C },
  { id: 'complex-star',  label: 'Complex Star',     shortcut: '',   description: 'Draw self-intersecting stars',           engine: 'titangeometry', engineMethod: 'drawComplexStar',  maturity: B },
  { id: 'graph-paper',   label: 'Graph Paper',      shortcut: '',   description: 'Draw grid of rectangles',                engine: 'titangeometry', engineMethod: 'drawGraphPaper',   maturity: C },
  { id: 'spiral',        label: 'Spiral',           shortcut: '',   description: 'Draw logarithmic or symmetrical spiral', engine: 'titangeometry', engineMethod: 'drawSpiral',       maturity: B },
];

const TEXT_TOOLS: ToolDef[] = [
  { id: 'artistic-text',  label: 'Artistic Text',  shortcut: 'F8', description: 'Add standalone text',                   engine: 'truepath-engine', engineMethod: 'drawArtisticText',  maturity: C, primary: true },
  { id: 'paragraph-text', label: 'Paragraph Text', shortcut: '',   description: 'Add text inside a frame',               engine: 'truepath-engine', engineMethod: 'drawParagraphText', maturity: B },
];

const CONNECTOR_TOOLS: ToolDef[] = [
  { id: 'straight-connector',  label: 'Straight Connector',     shortcut: '', description: 'Connect objects with straight lines', engine: 'titangeometry', engineMethod: 'drawConnector',                maturity: X, primary: true },
  { id: 'right-angle-connector', label: 'Right-Angle Connector', shortcut: '', description: 'Connect with right-angle paths',     engine: 'titangeometry', engineMethod: 'drawRightAngleConnector',      maturity: X },
];

const DIMENSION_TOOLS: ToolDef[] = [
  { id: 'parallel-dimension', label: 'Parallel Dimension', shortcut: '', description: 'Measure parallel distance',        engine: 'titangeometry', engineMethod: 'dimParallel',     maturity: X, primary: true },
  { id: 'angular-dimension',  label: 'Angular Dimension',  shortcut: '', description: 'Measure angle between objects',     engine: 'titangeometry', engineMethod: 'dimAngular',      maturity: X },
  { id: 'segment-dimension',  label: 'Segment Dimension',  shortcut: '', description: 'Measure segment length',           engine: 'titangeometry', engineMethod: 'dimSegment',      maturity: X },
];

const INTERACTIVE_TOOLS: ToolDef[] = [
  { id: 'blend',     label: 'Blend',     shortcut: '', description: 'Blend between two objects',           engine: 'titangeometry',       engineMethod: 'interactiveBlend',      maturity: P, primary: true },
  { id: 'contour',   label: 'Contour',   shortcut: '', description: 'Create contour/inline/outline',      engine: 'titanoffset',         engineMethod: 'interactiveContour',    maturity: P },
  { id: 'shadow',    label: 'Shadow',    shortcut: '', description: 'Add drop shadow effect',             engine: 'plotvision-engine',   engineMethod: 'interactiveShadow',     maturity: P },
  { id: 'glow',      label: 'Glow',      shortcut: '', description: 'Add glow effect',                    engine: 'plotvision-engine',   engineMethod: 'interactiveGlow',       maturity: P },
  { id: 'distort',   label: 'Distort',   shortcut: '', description: 'Distort object shape',               engine: 'titangeometry',       engineMethod: 'interactiveDistort',    maturity: P },
  { id: 'envelope',  label: 'Envelope',  shortcut: '', description: 'Fit object to envelope shape',       engine: 'titangeometry',       engineMethod: 'interactiveEnvelope',   maturity: P },
  { id: 'extrude',   label: 'Extrude',   shortcut: '', description: 'Create 3D extrusion',                engine: 'plotvision-engine',   engineMethod: 'interactiveExtrude',    maturity: P },
];

const BOOLEAN_TOOLS: ToolDef[] = [
  { id: 'boolean-union',     label: 'Union',     shortcut: '', description: 'Merge overlapping objects',           engine: 'titanboolean', engineMethod: 'booleanUnion',     maturity: B, primary: true },
  { id: 'boolean-intersect', label: 'Intersect', shortcut: '', description: 'Keep overlapping area',              engine: 'titanboolean', engineMethod: 'booleanIntersect', maturity: B },
  { id: 'boolean-subtract',  label: 'Subtract',  shortcut: '', description: 'Subtract front from back',           engine: 'titanboolean', engineMethod: 'booleanSubtract',  maturity: B },
  { id: 'boolean-exclude',   label: 'Exclude',   shortcut: '', description: 'Remove overlapping area',            engine: 'titanboolean', engineMethod: 'booleanExclude',   maturity: B },
  { id: 'boolean-simplify',  label: 'Simplify',  shortcut: '', description: 'Remove hidden overlapping areas',    engine: 'titanboolean', engineMethod: 'booleanSimplify',  maturity: B },
  { id: 'boolean-trim',      label: 'Trim',      shortcut: '', description: 'Trim objects at intersections',       engine: 'titanboolean', engineMethod: 'booleanTrim',      maturity: B },
  { id: 'boolean-weld',      label: 'Weld',      shortcut: '', description: 'Merge into single outline',          engine: 'titanboolean', engineMethod: 'booleanWeld',      maturity: B },
];

const FILL_TOOLS: ToolDef[] = [
  { id: 'uniform-fill',     label: 'Uniform Fill',     shortcut: '', description: 'Apply solid color fill',             engine: 'titancolor', engineMethod: 'fillUniform',     maturity: C, primary: true },
  { id: 'gradient-fill',    label: 'Fountain Fill',    shortcut: '', description: 'Apply gradient fill',                engine: 'titancolor', engineMethod: 'fillGradient',    maturity: C },
  { id: 'pattern-fill',     label: 'Pattern Fill',     shortcut: '', description: 'Apply pattern fill',                 engine: 'titancolor', engineMethod: 'fillPattern',     maturity: B },
  { id: 'mesh-fill',        label: 'Mesh Fill',        shortcut: '', description: 'Apply mesh gradient fill',           engine: 'titancolor', engineMethod: 'fillMesh',        maturity: P },
  { id: 'postscript-fill',  label: 'PostScript Fill',  shortcut: '', description: 'Apply PostScript fill',              engine: 'titancolor', engineMethod: 'fillPostscript',  maturity: P },
];

const EYEDROPPER_TOOLS: ToolDef[] = [
  { id: 'color-picker',      label: 'Color Picker',      shortcut: 'I', description: 'Pick color from page',             engine: 'titancolor',       engineMethod: 'pickColor',       maturity: C, primary: true },
  { id: 'attribute-picker',  label: 'Attribute Picker',  shortcut: '',  description: 'Pick attributes from object',     engine: 'titangeometry',    engineMethod: 'pickAttributes',  maturity: C },
];

const EFFECT_TOOLS: ToolDef[] = [
  { id: 'drop-shadow',  label: 'Drop Shadow',  shortcut: '', description: 'Apply drop shadow',                  engine: 'plotvision-engine', engineMethod: 'effectShadow',    maturity: P, primary: true },
  { id: 'inner-shadow', label: 'Inner Shadow', shortcut: '', description: 'Apply inner shadow',                 engine: 'plotvision-engine', engineMethod: 'effectInnerShadow', maturity: P },
  { id: 'bevel',        label: 'Bevel',        shortcut: '', description: 'Apply bevel effect',                 engine: 'plotvision-engine', engineMethod: 'effectBevel',     maturity: P },
  { id: 'emboss',       label: 'Emboss',       shortcut: '', description: 'Apply emboss effect',                engine: 'plotvision-engine', engineMethod: 'effectEmboss',    maturity: P },
];

const RASTER_TOOLS: ToolDef[] = [
  { id: 'image-adjust',    label: 'Image Adjust',    shortcut: '', description: 'Brightness, contrast, gamma',    engine: 'titanrippen', engineMethod: 'adjustImage',     maturity: P, primary: true },
  { id: 'blur',            label: 'Blur',            shortcut: '', description: 'Gaussian, motion, or lens blur', engine: 'titanrippen', engineMethod: 'blurImage',       maturity: P },
  { id: 'sharpen',         label: 'Sharpen',         shortcut: '', description: 'Sharpen image details',          engine: 'titanrippen', engineMethod: 'sharpenImage',    maturity: P },
  { id: 'noise',           label: 'Noise',           shortcut: '', description: 'Add or remove noise',            engine: 'titanrippen', engineMethod: 'noiseImage',      maturity: P },
  { id: 'color-transform', label: 'Color Transform', shortcut: '', description: 'Convert color spaces',            engine: 'titancolor',  engineMethod: 'transformColor',  maturity: B },
];

const VIEW_TOOLS: ToolDef[] = [
  { id: 'zoom', shortcut: 'Z',   label: 'Zoom', description: 'Zoom into the page',        engine: 'plotvision-engine', engineMethod: 'zoom',         maturity: C, primary: true },
  { id: 'pan',  shortcut: 'H',   label: 'Pan',  description: 'Pan the viewport',           engine: 'plotvision-engine', engineMethod: 'pan',          maturity: C },
  { id: 'fit',  shortcut: 'F4',  label: 'Fit',  description: 'Fit page to window',         engine: 'plotvision-engine', engineMethod: 'fitToWindow',  maturity: C },
];

const AI_TOOLS: ToolDef[] = [
  { id: 'ai-layout-hints',  shortcut: 'Alt+L', label: 'Layout Hints',  description: 'AI suggestions for alignment, distribution, and spacing', engine: 'titangeometry', engineMethod: 'layoutHints',  maturity: B, primary: true },
  { id: 'ai-auto-align',    shortcut: '',       label: 'Auto Align',    description: 'Automatically align selected shapes',                 engine: 'titangeometry', engineMethod: 'autoAlign',    maturity: B },
  { id: 'ai-auto-distribute',shortcut: '',       label: 'Auto Distribute',description: 'Evenly distribute selected shapes',                  engine: 'titangeometry', engineMethod: 'autoDistribute',maturity: B },
  { id: 'ai-optimize-layout',shortcut: 'Alt+O', label: 'Optimize Layout',description: 'Apply all AI suggestions at once',                   engine: 'titangeometry', engineMethod: 'optimizeLayout',maturity: P },
];

// ── Family Registry ──────────────────────────────────────────────────────────

export const TOOL_FAMILIES: ToolFamily[] = [
  { id: 'selection',   name: 'Selection',           icon: 'pick',          engine: 'titangeometry',       tools: SELECTION_TOOLS,     defaultToolId: 'pick' },
  { id: 'shape-edit',  name: 'Shape Edit',          icon: 'shape-edit',    engine: 'titangeometry',       tools: SHAPE_TOOLS,         defaultToolId: 'shape-edit' },
  { id: 'crop',        name: 'Crop & Knife',         icon: 'crop',          engine: 'titangeometry',       tools: CROP_TOOLS,          defaultToolId: 'crop' },
  { id: 'draw',        name: 'Draw',                 icon: 'pen',           engine: 'titangeometry',       tools: DRAW_TOOLS,          defaultToolId: 'pen' },
  { id: 'rect',        name: 'Rectangle',            icon: 'rect',          engine: 'titangeometry',       tools: RECT_TOOLS,          defaultToolId: 'rect' },
  { id: 'ellipse',     name: 'Ellipse',              icon: 'ellipse',       engine: 'titangeometry',       tools: ELLIPSE_TOOLS,       defaultToolId: 'ellipse' },
  { id: 'polygon',     name: 'Polygon & Star',       icon: 'polygon',       engine: 'titangeometry',       tools: POLYGON_TOOLS,       defaultToolId: 'polygon' },
  { id: 'text',        name: 'Text',                 icon: 'text',          engine: 'truepath-engine',     tools: TEXT_TOOLS,          defaultToolId: 'artistic-text' },
  { id: 'connector',   name: 'Connector',            icon: 'connector',     engine: 'titangeometry',       tools: CONNECTOR_TOOLS,    defaultToolId: 'straight-connector' },
  { id: 'dimension',   name: 'Dimension',            icon: 'dimension',     engine: 'titangeometry',       tools: DIMENSION_TOOLS,    defaultToolId: 'parallel-dimension' },
  { id: 'interactive', name: 'Interactive',           icon: 'blend',         engine: 'titangeometry',       tools: INTERACTIVE_TOOLS,  defaultToolId: 'blend' },
  { id: 'boolean',     name: 'Boolean',              icon: 'boolean-union', engine: 'titanboolean',        tools: BOOLEAN_TOOLS,      defaultToolId: 'boolean-union' },
  { id: 'fill',        name: 'Fill',                 icon: 'uniform-fill',  engine: 'titancolor',          tools: FILL_TOOLS,         defaultToolId: 'uniform-fill' },
  { id: 'eyedropper',  name: 'Eyedropper',           icon: 'color-picker',  engine: 'titancolor',          tools: EYEDROPPER_TOOLS,   defaultToolId: 'color-picker' },
  { id: 'effects',     name: 'Effects',              icon: 'drop-shadow',   engine: 'plotvision-engine',   tools: EFFECT_TOOLS,       defaultToolId: 'drop-shadow' },
  { id: 'raster',      name: 'Raster',               icon: 'image-adjust',  engine: 'titanrippen',         tools: RASTER_TOOLS,       defaultToolId: 'image-adjust' },
  { id: 'view',        name: 'View',                 icon: 'zoom',          engine: 'plotvision-engine',   tools: VIEW_TOOLS,         defaultToolId: 'zoom' },
  { id: 'ai',          name: 'AI Layout',            icon: 'ai-layout-hints',engine: 'titangeometry',      tools: AI_TOOLS,           defaultToolId: 'ai-layout-hints' },
];

// ── Lookup Helpers ───────────────────────────────────────────────────────────

export function getToolById(toolId: string): { family: ToolFamily; tool: ToolDef } | null {
  for (const family of TOOL_FAMILIES) {
    const tool = family.tools.find((t) => t.id === toolId);
    if (tool) return { family, tool };
  }
  return null;
}

export function getDefaultTool(): { family: ToolFamily; tool: ToolDef } {
  const family = TOOL_FAMILIES[0]!;
  const tool = family.tools.find((t) => t.id === family.defaultToolId) ?? family.tools[0]!;
  return { family, tool };
}

/** All keyboard shortcuts mapped to tool IDs */
export function getShortcutMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const family of TOOL_FAMILIES) {
    for (const tool of family.tools) {
      if (tool.shortcut) map[tool.shortcut.toLowerCase()] = tool.id;
    }
  }
  return map;
}

/** Color for maturity dot */
export function getMaturityColor(m: ToolMaturity): string {
  switch (m) {
    case 'certified': return '#1f8a6d';
    case 'beta':      return '#92d7bd';
    case 'preview':   return '#d1892b';
    case 'planned':   return '#4a5568';
  }
}

/** Label for maturity */
export function getMaturityLabel(m: ToolMaturity): string {
  switch (m) {
    case 'certified': return 'Certified';
    case 'beta':      return 'Beta';
    case 'preview':   return 'Preview';
    case 'planned':   return 'Planned';
  }
}
