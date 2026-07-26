import type { WorkspaceId } from '../workspace-config.js';

export interface CanvasOverlay {
  type: 'bed' | 'roll' | 'platen' | 'sheet';
  widthMm: number;
  heightMm: number;
  label: string;
  color: string;
}

export interface LayerDef {
  id: string;
  name: string;
  color: string;
  defaultOn: boolean;
  description: string;
}

export interface ToolDef {
  id: string;
  label: string;
  type: 'toggle' | 'slider' | 'button' | 'select';
  description: string;
  defaultValue?: number | boolean | string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: { value: string; label: string }[];
}

export interface LeftToolDef {
  id: string;
  label: string;
  icon: string;
}

export interface RightTabDef {
  id: string;
  label: string;
  description: string;
  icon: string;
}

export interface ModuleConfig {
  id: WorkspaceId;
  name: string;
  overlays: CanvasOverlay[];
  layers: LayerDef[];
  tools: ToolDef[];
  leftTools: LeftToolDef[];
  rightTabs: RightTabDef[];
}

export const MODULE_CONFIGS: Record<WorkspaceId, ModuleConfig> = {
  rip: {
    id: 'rip',
    name: 'RIP',
    overlays: [
      { type: 'bed', widthMm: 1200, heightMm: 900, label: 'Media (1200×900mm)', color: '#6C5CE7' },
    ],
    layers: [
      { id: 'color', name: 'Color (CMYK)', color: '#00B894', defaultOn: true, description: 'CMYK color channels' },
    ],
    tools: [
      { id: 'resolution', label: 'Resolution', type: 'select', description: 'Print resolution', defaultValue: '1440', options: [
        { value: '720', label: '720 DPI' },
        { value: '1440', label: '1440 DPI' },
      ]},
    ],
    leftTools: [
      { id: 'select', label: 'Selection & Transform', icon: 'select' },
      { id: 'pan', label: 'Pan Canvas', icon: 'pan' },
    ],
    rightTabs: [
      { id: 'layers', label: 'Layers', description: 'Layer stack & visibility', icon: 'layers' },
      { id: 'properties', label: 'Properties', description: 'Substrate & job properties', icon: 'properties' },
    ],
  },
  'uv-flatbed': {
    id: 'uv-flatbed',
    name: 'UV Flatbed',
    overlays: [
      { type: 'bed', widthMm: 1200, heightMm: 900, label: 'Flatbed (1200×900mm)', color: '#6C5CE7' },
      { type: 'bed', widthMm: 2500, heightMm: 1300, label: 'Grand Bed (2500×1300mm)', color: '#A29BFE' },
    ],
    layers: [
      { id: 'varnish', name: 'Varnish / Gloss', color: '#DFE6E9', defaultOn: true, description: 'Spot varnish, texture maps, embossing height' },
      { id: 'color', name: 'Color (CMYK + Lc Lm)', color: '#00B894', defaultOn: true, description: 'CMYK + Light Cyan + Light Magenta channels' },
      { id: 'white', name: 'White (Undercoat)', color: '#FFFFFF', defaultOn: true, description: 'White undercoat, overcoat, or sandwich mode' },
    ],
    tools: [
      { id: 'z-height', label: 'Z-Height Clearance', type: 'slider', description: 'Printhead-to-substrate distance', min: 0, max: 100, step: 0.5, unit: 'mm', defaultValue: 1.5 },
      { id: 'emboss-depth', label: '3D Emboss Depth', type: 'slider', description: 'White-ink pass multiplier for tactile textures', min: 0, max: 10, step: 0.5, unit: 'mm', defaultValue: 0 },
      { id: 'uv-intensity', label: 'UV LED Intensity', type: 'slider', description: 'Curing lamp power (matte ↔ high-gloss)', min: 20, max: 100, step: 5, unit: '%', defaultValue: 70 },
      { id: 'white-mode', label: 'White Mode', type: 'select', description: 'White ink layer strategy', defaultValue: 'undercoat', options: [
        { value: 'undercoat', label: 'Undercoat' },
        { value: 'overcoat', label: 'Overcoat' },
        { value: 'sandwich', label: 'Sandwich (W-C-W)' },
      ]},
      { id: 'vacuum-zones', label: 'Vacuum Zones', type: 'toggle', description: 'Toggle vacuum hold-down zones on bed', defaultValue: true },
      { id: 'registration-pins', label: 'Corner Registration Pins', type: 'toggle', description: 'Show physical origin pins', defaultValue: true },
    ],
    leftTools: [
      { id: 'select', label: 'Selection & Transform', icon: 'select' },
      { id: 'pan', label: 'Pan Canvas', icon: 'pan' },
      { id: 'measure', label: 'Physical Tape Measure', icon: 'measure' },
      { id: 'bed-pins', label: 'Set Registration Pins', icon: 'pin' },
      { id: 'varnish-brush', label: 'Spot Varnish / Gloss Paint', icon: 'brush' },
      { id: 'emboss-area', label: '3D Texture Map Area', icon: 'emboss' },
    ],
    rightTabs: [
      { id: 'layers', label: 'Layers', description: 'Layer stack & visibility', icon: 'layers' },
      { id: 'zheight', label: 'Z-Height', description: 'Clearance & emboss depth', icon: 'zheight' },
      { id: 'curing', label: 'UV Curing', description: 'LED lamp intensity & pass control', icon: 'curing' },
      { id: 'properties', label: 'Properties', description: 'Substrate & job properties', icon: 'properties' },
    ],
  },

  dtf: {
    id: 'dtf',
    name: 'DTF',
    overlays: [
      { type: 'roll', widthMm: 300, heightMm: 0, label: 'PET Film (300mm)', color: '#075E54' },
      { type: 'roll', widthMm: 600, heightMm: 0, label: 'PET Film (600mm)', color: '#00B894' },
      { type: 'roll', widthMm: 1200, heightMm: 0, label: 'PET Film (1200mm)', color: '#00CEC9' },
    ],
    layers: [
      { id: 'color', name: 'Color (CMYK)', color: '#00B894', defaultOn: true, description: 'CMYK color channels' },
      { id: 'white-base', name: 'White Base (Underbase)', color: '#FFFFFF', defaultOn: true, description: 'Solid white undercoat for dark garments' },
      { id: 'white-highlight', name: 'White Highlight', color: '#DFE6E9', defaultOn: false, description: 'Bright top-layer white for vivid prints' },
    ],
    tools: [
      { id: 'auto-mirror', label: 'Auto-Mirror on Import', type: 'toggle', description: 'Flip artwork horizontally for heat transfer', defaultValue: true },
      { id: 'white-choke', label: 'White Ink Choke', type: 'slider', description: 'Contract white underbase inside color edge (prevents halos)', min: 0.5, max: 3.0, step: 0.1, unit: 'px', defaultValue: 1.0 },
      { id: 'white-spread', label: 'White Ink Spread', type: 'slider', description: 'Expand white underbase beyond color edge', min: 0, max: 2.0, step: 0.1, unit: 'px', defaultValue: 0 },
      { id: 'gang-nest', label: 'Gang Sheet Auto-Nest', type: 'button', description: 'Rotate & pack logos onto film roll to eliminate waste' },
      { id: 'dryer-temp', label: 'Dryer Temperature', type: 'slider', description: 'TPU powder curing oven temperature', min: 100, max: 200, step: 5, unit: '°C', defaultValue: 160 },
      { id: 'powder-shake', label: 'Powder Shake Level', type: 'slider', description: 'TPU powder application intensity', min: 1, max: 5, step: 1, unit: 'level', defaultValue: 3 },
    ],
    leftTools: [
      { id: 'select', label: 'Selection & Transform', icon: 'select' },
      { id: 'pan', label: 'Pan Canvas', icon: 'pan' },
      { id: 'measure', label: 'Physical Tape Measure', icon: 'measure' },
      { id: 'gang-pack', label: 'Gang Sheet Auto-Packer', icon: 'gang' },
      { id: 'knockout', label: 'Garment Color Knockout', icon: 'knockout' },
      { id: 'mirror', label: 'Horizontal Mirror Flip', icon: 'mirror' },
    ],
    rightTabs: [
      { id: 'layers', label: 'Layers', description: 'Layer stack & visibility', icon: 'layers' },
      { id: 'white-ink', label: 'White Ink', description: 'Choke, spread & density', icon: 'white' },
      { id: 'gang-sheet', label: 'Gang Sheet', description: 'Nesting & packing', icon: 'gang' },
      { id: 'dryer', label: 'Dryer', description: 'Powder & curing profile', icon: 'dryer' },
    ],
  },

  dtg: {
    id: 'dtg',
    name: 'DTG',
    overlays: [
      { type: 'platen', widthMm: 356, heightMm: 406, label: 'Standard (14″×16″)', color: '#A29BFE' },
      { type: 'platen', widthMm: 254, heightMm: 305, label: 'Small (10″×12″)', color: '#6C5CE7' },
      { type: 'platen', widthMm: 406, heightMm: 508, label: 'Oversized (16″×20″)', color: '#0984E3' },
    ],
    layers: [
      { id: 'color', name: 'Color (CMYK)', color: '#00B894', defaultOn: true, description: 'CMYK color channels' },
      { id: 'white-base', name: 'White Underbase', color: '#FFFFFF', defaultOn: true, description: 'Solid white base coat for dark garments' },
      { id: 'white-highlight', name: 'White Highlight', color: '#DFE6E9', defaultOn: false, description: 'Bright top-layer white for vivid colors' },
    ],
    tools: [
      { id: 'garment-color', label: 'Garment Color', type: 'select', description: 'Background color for substrate masking', defaultValue: 'black', options: [
        { value: 'black', label: 'Black' },
        { value: 'navy', label: 'Navy' },
        { value: 'heather-grey', label: 'Heather Grey' },
        { value: 'white', label: 'White' },
      ]},
      { id: 'substrate-mask', label: 'Substrate Color Mask', type: 'toggle', description: 'Knock out black pixels to save ink on dark garments', defaultValue: true },
      { id: 'white-density', label: 'Underbase White Density', type: 'slider', description: 'Solid white base coat coverage', min: 50, max: 100, step: 1, unit: '%', defaultValue: 85 },
      { id: 'highlight-density', label: 'Highlight White Density', type: 'slider', description: 'Bright top-layer white intensity', min: 0, max: 100, step: 1, unit: '%', defaultValue: 60 },
      { id: 'pretreat-level', label: 'Pretreatment Level', type: 'slider', description: 'Liquid pretreat volume based on fabric blend', min: 10, max: 40, step: 1, unit: 'ml', defaultValue: 20 },
      { id: 'fabric-blend', label: 'Fabric Blend', type: 'select', description: 'Garment material type', defaultValue: '100-cotton', options: [
        { value: '100-cotton', label: '100% Cotton' },
        { value: '50-50', label: '50/50 Poly-Blend' },
        { value: 'tri-blend', label: 'Tri-Blend' },
      ]},
    ],
    leftTools: [
      { id: 'select', label: 'Selection & Transform', icon: 'select' },
      { id: 'pan', label: 'Pan Canvas', icon: 'pan' },
      { id: 'measure', label: 'Physical Tape Measure', icon: 'measure' },
      { id: 'platen-align', label: 'Platen Center Alignment', icon: 'platen' },
      { id: 'knockout-black', label: 'Black Shirt Knockout', icon: 'knockout' },
      { id: 'pretreat-area', label: 'Pretreatment Spray Bounds', icon: 'pretreat' },
    ],
    rightTabs: [
      { id: 'layers', label: 'Layers', description: 'Layer stack & visibility', icon: 'layers' },
      { id: 'substrate', label: 'Substrate', description: 'Garment color & masking', icon: 'substrate' },
      { id: 'white-density', label: 'White Density', description: 'Underbase & highlight levels', icon: 'white' },
      { id: 'pretreat', label: 'Pretreat', description: 'Pretreatment volume & blend', icon: 'pretreat' },
    ],
  },

  'eco-solvent': {
    id: 'eco-solvent',
    name: 'Eco-Solvent',
    overlays: [
      { type: 'roll', widthMm: 1370, heightMm: 0, label: 'Roll (1.37m)', color: '#00B894' },
      { type: 'roll', widthMm: 1600, heightMm: 0, label: 'Roll (1.6m)', color: '#00CEC9' },
      { type: 'roll', widthMm: 3200, heightMm: 0, label: 'Grand Roll (3.2m)', color: '#0984E3' },
    ],
    layers: [
      { id: 'color', name: 'Color (CMYK)', color: '#00B894', defaultOn: true, description: 'CMYK color channels' },
      { id: 'white', name: 'White (Spot)', color: '#FFFFFF', defaultOn: false, description: 'Spot white for vinyl substrates' },
    ],
    tools: [
      { id: 'auto-panel', label: 'Auto-Panel Generator', type: 'button', description: 'Split billboard into roll-width panels with seam overlaps' },
      { id: 'seam-overlap', label: 'Seam Overlap', type: 'slider', description: 'Overlap width between adjacent panels', min: 10, max: 25, step: 1, unit: 'mm', defaultValue: 15 },
      { id: 'tile-flip', label: 'Tile Flip Toggle', type: 'toggle', description: 'Alternate panel orientation to balance color shifts', defaultValue: false },
      { id: 'grommet-spacing', label: 'Grommet / Eyelet Spacing', type: 'slider', description: 'Punch-hole target marks along banner edges', min: 200, max: 1000, step: 50, unit: 'mm', defaultValue: 400 },
      { id: 'pre-heater', label: 'Pre-Heater Temp', type: 'slider', description: 'Media pre-heating temperature', min: 30, max: 60, step: 1, unit: '°C', defaultValue: 40 },
      { id: 'print-heater', label: 'Print-Heater Temp', type: 'slider', description: 'Print-zone temperature', min: 25, max: 50, step: 1, unit: '°C', defaultValue: 35 },
      { id: 'post-dryer', label: 'Post-Dryer Temp', type: 'slider', description: 'Exit drying temperature', min: 30, max: 70, step: 1, unit: '°C', defaultValue: 45 },
    ],
    leftTools: [
      { id: 'select', label: 'Selection & Transform', icon: 'select' },
      { id: 'pan', label: 'Pan Canvas', icon: 'pan' },
      { id: 'measure', label: 'Physical Tape Measure', icon: 'measure' },
      { id: 'paneling', label: 'Auto-Paneling Split Tool', icon: 'panel' },
      { id: 'grommets', label: 'Grommet Marker Tool', icon: 'grommet' },
      { id: 'crop', label: 'Media Crop & Bleed', icon: 'crop' },
    ],
    rightTabs: [
      { id: 'layers', label: 'Layers', description: 'Layer stack & visibility', icon: 'layers' },
      { id: 'paneling', label: 'Paneling', description: 'Seam overlap & tile flip', icon: 'panel' },
      { id: 'heaters', label: 'Heaters', description: 'Pre, print & post temperatures', icon: 'heater' },
      { id: 'properties', label: 'Properties', description: 'Roll width & job settings', icon: 'properties' },
    ],
  },

  'hard-solvent': {
    id: 'hard-solvent',
    name: 'Hard Solvent',
    overlays: [
      { type: 'roll', widthMm: 3200, heightMm: 0, label: 'Heavy Roll (3.2m)', color: '#D63031' },
      { type: 'roll', widthMm: 5000, heightMm: 0, label: 'Grand Roll (5.0m)', color: '#E17055' },
    ],
    layers: [
      { id: 'color', name: 'Color (CMYK)', color: '#00B894', defaultOn: true, description: 'CMYK color channels' },
    ],
    tools: [
      { id: 'ink-limit', label: 'Total Ink Limit (TIL)', type: 'slider', description: 'Hard cap on combined CMYK coverage to prevent bleeding', min: 200, max: 350, step: 5, unit: '%', defaultValue: 280 },
      { id: 'anti-banding', label: 'Anti-Banding Engine', type: 'toggle', description: 'Pass-smoothing to eliminate horizontal banding', defaultValue: true },
      { id: 'interlace', label: 'Interlace Pass Mode', type: 'select', description: 'Print direction pass sequence', defaultValue: 'bi-dir-8', options: [
        { value: 'uni-4', label: 'Uni-Dir 4-Pass' },
        { value: 'bi-4', label: 'Bi-Dir 4-Pass' },
        { value: 'uni-8', label: 'Uni-Dir 8-Pass' },
        { value: 'bi-8', label: 'Bi-Dir 8-Pass' },
      ]},
      { id: 'hem-margin', label: 'Hem / Weld Margin', type: 'slider', description: 'Extra media for thermal welding, pocket folds, rope hems', min: 0, max: 100, step: 5, unit: 'mm', defaultValue: 30 },
      { id: 'mesh-margin', label: 'Mesh Safety Margin', type: 'slider', description: 'Wind-blowout safety margin for mesh banners', min: 0, max: 50, step: 5, unit: 'mm', defaultValue: 15 },
    ],
    leftTools: [
      { id: 'select', label: 'Selection & Transform', icon: 'select' },
      { id: 'pan', label: 'Pan Canvas', icon: 'pan' },
      { id: 'measure', label: 'Physical Tape Measure', icon: 'measure' },
      { id: 'paneling', label: 'Billboard Paneling', icon: 'panel' },
      { id: 'weld-margins', label: 'Thermal Weld Margins', icon: 'weld' },
    ],
    rightTabs: [
      { id: 'layers', label: 'Layers', description: 'Layer stack & visibility', icon: 'layers' },
      { id: 'til', label: 'TIL', description: 'Total ink limit guard', icon: 'ink' },
      { id: 'anti-banding', label: 'Anti-Banding', description: 'Pass smoothing & interlace', icon: 'banding' },
      { id: 'hem', label: 'Hem & Weld', description: 'Media margin controls', icon: 'hem' },
    ],
  },

  sublimation: {
    id: 'sublimation',
    name: 'Sublimation',
    overlays: [
      { type: 'roll', widthMm: 1100, heightMm: 0, label: 'Paper Roll (1.1m)', color: '#E17055' },
      { type: 'roll', widthMm: 1600, heightMm: 0, label: 'Paper Roll (1.6m)', color: '#FDCB6E' },
      { type: 'roll', widthMm: 1900, heightMm: 0, label: 'Paper Roll (1.9m)', color: '#00B894' },
    ],
    layers: [
      { id: 'color', name: 'Color (CMYK)', color: '#00B894', defaultOn: true, description: 'CMYK color channels for transfer paper' },
    ],
    tools: [
      { id: 'auto-mirror', label: 'Auto-Mirror & Transfer Flip', type: 'toggle', description: 'Flip graphics for heat-press transfer', defaultValue: true },
      { id: 'shrink-x', label: 'Shrinkage Compensation X', type: 'slider', description: 'Horizontal scaling to offset fabric shrinkage', min: -5, max: 5, step: 0.1, unit: '%', defaultValue: 1.5 },
      { id: 'shrink-y', label: 'Shrinkage Compensation Y', type: 'slider', description: 'Vertical scaling to offset fabric shrinkage', min: -5, max: 5, step: 0.1, unit: '%', defaultValue: 2.2 },
      { id: 'icc-profile', label: 'ICC Profile', type: 'select', description: 'Color profile for wet transfer paper ink release', defaultValue: 'polyester-standard', options: [
        { value: 'polyester-standard', label: 'Polyester Standard' },
        { value: 'polyester-vivid', label: 'Polyester Vivid' },
        { value: 'ceramic-mug', label: 'Ceramic / Mug' },
        { value: 'soft-signage', label: 'Soft Signage' },
      ]},
      { id: 'heat-press-temp', label: 'Heat Press Temperature', type: 'slider', description: 'Recommended transfer temperature', min: 180, max: 220, step: 5, unit: '°C', defaultValue: 200 },
      { id: 'press-time', label: 'Press Time', type: 'slider', description: 'Recommended heat press duration', min: 30, max: 90, step: 5, unit: 'sec', defaultValue: 45 },
    ],
    leftTools: [
      { id: 'select', label: 'Selection & Transform', icon: 'select' },
      { id: 'pan', label: 'Pan Canvas', icon: 'pan' },
      { id: 'measure', label: 'Physical Tape Measure', icon: 'measure' },
      { id: 'shrink-comp', label: 'Shrinkage Compensation Scale', icon: 'shrink' },
      { id: 'mirror', label: 'Paper Transfer Flip', icon: 'mirror' },
    ],
    rightTabs: [
      { id: 'layers', label: 'Layers', description: 'Layer stack & visibility', icon: 'layers' },
      { id: 'shrinkage', label: 'Shrinkage', description: 'X/Y scaling compensation', icon: 'shrink' },
      { id: 'icc', label: 'ICC Profile', description: 'Color profile selection', icon: 'color' },
      { id: 'heat-press', label: 'Heat Press', description: 'Temperature & time settings', icon: 'heat' },
    ],
  },

  latex: {
    id: 'latex',
    name: 'Latex',
    overlays: [
      { type: 'roll', widthMm: 1370, heightMm: 0, label: 'Media Roll (1.37m)', color: '#0984E3' },
      { type: 'roll', widthMm: 1600, heightMm: 0, label: 'Media Roll (1.6m)', color: '#74B9FF' },
      { type: 'roll', widthMm: 3200, heightMm: 0, label: 'Grand Roll (3.2m)', color: '#A29BFE' },
    ],
    layers: [
      { id: 'color', name: 'Color (CMYK)', color: '#00B894', defaultOn: true, description: 'CMYK color channels' },
      { id: 'optimizer', name: 'Optimizer / Primer', color: '#DFE6E9', defaultOn: true, description: 'Pre-treatment bonding agent for ink fixation' },
    ],
    tools: [
      { id: 'curing-temp', label: 'Curing Temperature', type: 'slider', description: 'Heat level for latex ink fixation', min: 60, max: 100, step: 2, unit: '°C', defaultValue: 80 },
      { id: 'airflow', label: 'Airflow Level', type: 'slider', description: 'Drying airflow intensity', min: 30, max: 100, step: 5, unit: '%', defaultValue: 70 },
      { id: 'optimizer-level', label: 'Optimizer / Primer Level', type: 'slider', description: 'Pre-treatment bonding agent jetting ratio', min: 0, max: 100, step: 5, unit: '%', defaultValue: 50 },
      { id: 'double-sided', label: 'Double-Sided Print', type: 'toggle', description: 'Generate top/bottom registration barcodes for blockout banners', defaultValue: false },
      { id: 'opos-align', label: 'OPOS / Barcode Alignment', type: 'toggle', description: 'Optical registration sensor mark bands', defaultValue: true },
      { id: 'media-type', label: 'Media Type', type: 'select', description: 'Vinyl type for heat algorithm selection', defaultValue: 'calendered', options: [
        { value: 'cast', label: 'Cast Vinyl' },
        { value: 'calendered', label: 'Calendered Vinyl' },
        { value: 'wallcovering', label: 'Wallcovering' },
        { value: 'blockout', label: 'Blockout Banner' },
      ]},
    ],
    leftTools: [
      { id: 'select', label: 'Selection & Transform', icon: 'select' },
      { id: 'pan', label: 'Pan Canvas', icon: 'pan' },
      { id: 'measure', label: 'Physical Tape Measure', icon: 'measure' },
      { id: 'barcode-mark', label: 'Optical Sensor Barcodes', icon: 'barcode' },
      { id: 'double-side', label: 'Double-Sided Print Align', icon: 'double' },
    ],
    rightTabs: [
      { id: 'layers', label: 'Layers', description: 'Layer stack & visibility', icon: 'layers' },
      { id: 'curing', label: 'Curing', description: 'Temperature & airflow', icon: 'heat' },
      { id: 'optimizer', label: 'Optimizer', description: 'Primer level & media type', icon: 'primer' },
      { id: 'double-sided', label: 'Double-Sided', description: 'Registration & alignment', icon: 'double' },
    ],
  },

  aqueous: {
    id: 'aqueous',
    name: 'Aqueous',
    overlays: [
      { type: 'sheet', widthMm: 432, heightMm: 559, label: 'Cut Sheet (A2)', color: '#74B9FF' },
      { type: 'roll', widthMm: 610, heightMm: 0, label: 'Fine Art Roll (610mm)', color: '#0984E3' },
      { type: 'roll', widthMm: 1118, heightMm: 0, label: 'Wide Roll (1.118m)', color: '#A29BFE' },
    ],
    layers: [
      { id: 'color', name: 'Color (CMYK)', color: '#00B894', defaultOn: true, description: 'CMYK color channels' },
    ],
    tools: [
      { id: 'black-mode', label: 'Multi-Black Density', type: 'select', description: 'Toggle between Photo Black (glossy) and Matte Black (rag)', defaultValue: 'photo-black', options: [
        { value: 'photo-black', label: 'Photo Black (Glossy)' },
        { value: 'matte-black', label: 'Matte Black (Rag)' },
      ]},
      { id: 'dithering', label: 'Dithering Algorithm', type: 'select', description: 'Dot placement for halftone elimination', defaultValue: 'stochastic', options: [
        { value: 'stochastic', label: 'Stochastic (Fine Art)' },
        { value: 'halftone', label: 'Halftone (Standard)' },
        { value: 'error-diffusion', label: 'Error Diffusion' },
      ]},
      { id: 'dpi', label: 'Print Resolution', type: 'select', description: 'Output resolution', defaultValue: '2880', options: [
        { value: '1440', label: '1440 DPI' },
        { value: '2880', label: '2880 DPI' },
        { value: '5760', label: '5760 DPI' },
      ]},
      { id: 'proofing-bar', label: 'Contract Proofing Bar', type: 'toggle', description: 'Attach FOGRA / Idealliance verification strips to margin', defaultValue: false },
      { id: 'borderless', label: 'Borderless Mode', type: 'toggle', description: 'Print to edge of media (no archival margins)', defaultValue: false },
      { id: 'icc-profile', label: 'ICC Profile', type: 'select', description: 'Color profile for substrate', defaultValue: 'premium-gloss', options: [
        { value: 'premium-gloss', label: 'Premium Glossy Photo' },
        { value: 'premium-matte', label: 'Premium Matte Rag' },
        { value: 'canvas', label: 'Canvas Matte' },
        { value: 'fine-art', label: 'Fine Art Cotton' },
      ]},
    ],
    leftTools: [
      { id: 'select', label: 'Selection & Transform', icon: 'select' },
      { id: 'pan', label: 'Pan Canvas', icon: 'pan' },
      { id: 'measure', label: 'Physical Tape Measure', icon: 'measure' },
      { id: 'borderless', label: 'Borderless Canvas Trim', icon: 'crop' },
      { id: 'proof-strip', label: 'FOGRA Color Control Strip', icon: 'proof' },
    ],
    rightTabs: [
      { id: 'layers', label: 'Layers', description: 'Layer stack & visibility', icon: 'layers' },
      { id: 'black-mode', label: 'Black Mode', description: 'Photo vs matte black ink', icon: 'ink' },
      { id: 'dithering', label: 'Dithering', description: 'Dot placement algorithm', icon: 'dither' },
      { id: 'proofing', label: 'Proofing', description: 'FOGRA strips & borderless', icon: 'proof' },
    ],
  },
};
