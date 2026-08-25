// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Menu Bar
// Full production menu bar matching CorelDRAW / ONYX / Flexi standards.
// Dropdown menus wired to real canvas operations.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useCanvasStore } from '../store/canvas-store.js';

interface MenuItem {
  label: string;
  shortcut?: string;
  action?: () => void;
  divider?: boolean;
  disabled?: boolean;
  submenu?: MenuItem[];
}

interface MenuDef {
  id: string;
  label: string;
  items: MenuItem[];
}

interface MenuBarProps {
  onImport?: () => void;
  onContour?: () => void;
  onNest?: () => void;
  onPlotCut?: () => void;
  onPreferences?: () => void;
  onCutterSetup?: () => void;
}

export function MenuBar({ onImport, onContour, onNest, onPlotCut, onPreferences, onCutterSetup }: MenuBarProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [openSubmenu, setOpenSubmenu] = useState<string | null>(null);
  const menuBarRef = useRef<HTMLDivElement>(null);

  const shapes = useCanvasStore((s) => s.shapes);
  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const newDocument = useCanvasStore((s) => s.newDocument);
  const store = useCanvasStore.getState;

  const menus: MenuDef[] = [
    {
      id: 'file',
      label: 'File',
      items: [
        { label: 'New', shortcut: 'Ctrl+N', action: newDocument },
        { label: 'Open...', shortcut: 'Ctrl+O', disabled: true },
        { label: 'Open Recent', disabled: true, submenu: [] },
        { divider: true, label: '' },
        { label: 'Save', shortcut: 'Ctrl+S', disabled: true },
        { label: 'Save As...', shortcut: 'Ctrl+Shift+S', disabled: true },
        { label: 'Save as Template...', disabled: true },
        { divider: true, label: '' },
        { label: 'Import Vector...', shortcut: 'Ctrl+I', action: onImport },
        { label: 'Export...', shortcut: 'Ctrl+E', action: () => exportSVG(shapes) },
        { label: 'Export As...', disabled: true },
        { divider: true, label: '' },
        { label: 'Plot & Cut Job...', shortcut: 'Ctrl+P', action: onPlotCut },
        { label: 'Print Setup...', disabled: true },
        { divider: true, label: '' },
        { label: 'Send to...', disabled: true },
        { label: 'Publish to PDF', disabled: true },
        { divider: true, label: '' },
        { label: 'Document Properties...', disabled: true },
        { label: 'Preferences...', shortcut: 'Ctrl+J', action: onPreferences },
        { divider: true, label: '' },
        { label: 'Close', shortcut: 'Ctrl+W', action: () => { void window.titanPlotsync?.window.close(); } },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        { label: 'Undo', shortcut: 'Ctrl+Z', action: () => store().undo() },
        { label: 'Redo', shortcut: 'Ctrl+Shift+Z', action: () => store().redo() },
        { divider: true, label: '' },
        { label: 'Cut', shortcut: 'Ctrl+X', action: () => { copyToClipboard(shapes, selectedIds); store().pushUndo(); for (const id of selectedIds) store().removeShape(id); store().clearSelection(); } },
        { label: 'Copy', shortcut: 'Ctrl+C', action: () => copyToClipboard(shapes, selectedIds) },
        { label: 'Paste', shortcut: 'Ctrl+V', action: () => pasteFromClipboard(store) },
        { label: 'Paste Special...', disabled: true },
        { label: 'Duplicate', shortcut: 'Ctrl+D', action: () => store().duplicateSelected() },
        { label: 'Clone', disabled: true },
        { divider: true, label: '' },
        { label: 'Select All', shortcut: 'Ctrl+A', action: () => store().selectShapes(shapes.map((s) => s.id)) },
        { label: 'Deselect', shortcut: 'Esc', action: () => store().clearSelection() },
        { label: 'Select', disabled: true },
        { divider: true, label: '' },
        { label: 'Find and Replace...', disabled: true },
        { divider: true, label: '' },
        { label: 'Delete', shortcut: 'Del', action: () => { if (selectedIds.length > 0) { store().pushUndo(); for (const id of selectedIds) store().removeShape(id); store().clearSelection(); } } },
        { label: 'Delete Duplicate Objects', disabled: true },
        { divider: true, label: '' },
        { label: 'Link Objects', disabled: true },
        { label: 'Unlink Objects', disabled: true },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        { label: 'Zoom In', shortcut: '+', action: () => { const s = store(); s.setZoom(s.zoom * 1.2); } },
        { label: 'Zoom Out', shortcut: '-', action: () => { const s = store(); s.setZoom(s.zoom / 1.2); } },
        { label: 'Zoom to 100%', shortcut: 'Ctrl+1', action: () => store().setZoom(1) },
        { label: 'Zoom to Fit', shortcut: 'F4', action: () => store().setZoom(1) },
        { label: 'Zoom to Selection', shortcut: 'Shift+F2', disabled: true },
        { divider: true, label: '' },
        { label: 'Pan', disabled: true },
        { label: 'Scroll', disabled: true },
        { divider: true, label: '' },
        { label: 'Show Grid', disabled: true },
        { label: 'Show Rulers', disabled: true },
        { label: 'Show Guidelines', disabled: true },
        { label: 'Show Guides Object', disabled: true },
        { divider: true, label: '' },
        { label: 'Snap to Grid', action: () => store().toggleSnapToGrid() },
        { label: 'Snap to Guidelines', disabled: true },
        { label: 'Snap to Objects', disabled: true },
        { divider: true, label: '' },
        { label: 'Wireframe', disabled: true },
        { label: 'Enhanced', disabled: true },
        { label: 'Pixel', disabled: true },
        { label: 'Draft', disabled: true },
        { divider: true, label: '' },
        { label: 'Full-Screen Preview', shortcut: 'F9', disabled: true },
      ],
    },
    {
      id: 'layout',
      label: 'Layout',
      items: [
        { label: 'Insert Page...', shortcut: 'Ctrl+N', disabled: true },
        { label: 'Delete Page', disabled: true },
        { label: 'Rename Page...', disabled: true },
        { label: 'Go to Page...', disabled: true },
        { divider: true, label: '' },
        { label: 'Page Setup...', disabled: true },
        { label: 'Page Size', disabled: true },
        { label: 'Orientation', disabled: true },
        { label: 'Background...', disabled: true },
        { divider: true, label: '' },
        { label: 'Insert Layer...', disabled: true },
        { label: 'Delete Layer', disabled: true },
        { label: 'Rename Layer...', disabled: true },
        { label: 'Layer Properties...', disabled: true },
        { divider: true, label: '' },
        { label: 'Master Layer...', disabled: true },
        { divider: true, label: '' },
        { label: 'Guidelines Setup...', disabled: true },
        { label: 'Snap to Guidelines', disabled: true },
        { divider: true, label: '' },
        { label: 'Color Management...', disabled: true },
      ],
    },
    {
      id: 'object',
      label: 'Object',
      items: [
        { label: 'Insert', disabled: true },
        { divider: true, label: '' },
        { label: 'Duplicate', shortcut: 'Ctrl+D', action: () => store().duplicateSelected() },
        { label: 'Clone', disabled: true },
        { label: 'Symbol', disabled: true },
        { divider: true, label: '' },
        { label: 'Order', disabled: true, submenu: [
          { label: 'Bring to Front', shortcut: 'Shift+PgUp', action: () => { if (selectedIds.length === 1) store().bringToFront(selectedIds[0]!); } },
          { label: 'Bring Forward', shortcut: 'PgUp', action: () => { if (selectedIds.length === 1) store().bringForward(selectedIds[0]!); } },
          { label: 'Send Backward', shortcut: 'PgDn', action: () => { if (selectedIds.length === 1) store().sendBackward(selectedIds[0]!); } },
          { label: 'Send to Back', shortcut: 'Shift+PgDn', action: () => { if (selectedIds.length === 1) store().sendToBack(selectedIds[0]!); } },
        ]},
        { divider: true, label: '' },
        { label: 'Group', shortcut: 'Ctrl+G', action: () => store().groupSelected() },
        { label: 'Ungroup', shortcut: 'Ctrl+Shift+G', action: () => store().ungroupSelected() },
        { label: 'Ungroup All', disabled: true },
        { divider: true, label: '' },
        { label: 'Combine', shortcut: 'Ctrl+L', action: () => store().combineSelected() },
        { label: 'Break Apart', shortcut: 'Ctrl+K', action: () => store().breakApartSelected() },
        { label: 'Reverse Direction', action: () => { const s = store(); s.selectedIds.forEach(id => s.reversePath(id)); } },
        { divider: true, label: '' },
        { label: 'Boolean', disabled: true, submenu: [
          { label: 'Union', action: () => store().booleanOperation('union') },
          { label: 'Intersect', action: () => store().booleanOperation('intersect') },
          { label: 'Subtract', action: () => store().booleanOperation('subtract') },
          { label: 'Exclude', action: () => store().booleanOperation('exclude') },
        ]},
        { label: 'Convex Hull', action: () => store().convexHullSelected() },
        { label: 'Simplify', action: () => { if (selectedIds.length === 1) store().simplifySelected(2); } },
        { label: 'Smooth', action: () => store().smoothSelected() },
        { divider: true, label: '' },
        { label: 'Align and Distribute...', disabled: true },
        { label: 'Align Left', action: () => store().alignSelected('left') },
        { label: 'Align Center', action: () => store().alignSelected('center') },
        { label: 'Align Right', action: () => store().alignSelected('right') },
        { label: 'Align Top', action: () => store().alignSelected('top') },
        { label: 'Align Middle', action: () => store().alignSelected('middle') },
        { label: 'Align Bottom', action: () => store().alignSelected('bottom') },
        { divider: true, label: '' },
        { label: 'Distribute Horizontally', action: () => store().distributeSelected('horizontal') },
        { label: 'Distribute Vertically', action: () => store().distributeSelected('vertical') },
        { divider: true, label: '' },
        { label: 'Transformations', disabled: true },
        { label: 'Clear Transformations', disabled: true },
        { divider: true, label: '' },
        { label: 'Convert to Curves', shortcut: 'Ctrl+Q', disabled: true },
        { label: 'Convert Outline to Object', disabled: true },
        { divider: true, label: '' },
        { label: 'Clip PowerClip', disabled: true },
        { label: 'Place Inside Frame', disabled: true },
        { label: 'Extract Contents', disabled: true },
      ],
    },
    {
      id: 'effects',
      label: 'Effects',
      items: [
        { label: 'Adjust', disabled: true, submenu: [
          { label: 'Brightness/Contrast/Intensity...', disabled: true },
          { label: 'Color Balance...', disabled: true },
          { label: 'Gamma...', disabled: true },
          { label: 'Hue/Saturation/Lightness...', disabled: true },
          { label: 'Invert Colors', disabled: true },
          { label: 'Threshold...', disabled: true },
        ]},
        { label: 'Transform', disabled: true, submenu: [
          { label: 'Deform...', disabled: true },
          { label: 'Rotate...', disabled: true },
          { label: 'Scale...', disabled: true },
          { label: 'Skew...', disabled: true },
        ]},
        { divider: true, label: '' },
        { label: 'Artistic Media', disabled: true },
        { label: 'Camera', disabled: true },
        { label: 'Blur', disabled: true },
        { label: 'Contour', action: () => { if (selectedIds.length === 1) store().applyContour(10); } },
        { label: 'Creative', disabled: true },
        { label: 'Distort', disabled: true },
        { label: 'Envelope', disabled: true },
        { label: 'Extrude', disabled: true },
        { label: 'Frame', disabled: true },
        { label: 'Kaleidoscope', disabled: true },
        { label: 'Lens', disabled: true },
        { label: 'Lighting', disabled: true },
        { label: 'Line Crossfilter', disabled: true },
        { label: 'Mesh Fill', disabled: true },
        { label: 'Pattern Fill', disabled: true },
        { divider: true, label: '' },
        { label: 'Add Perspective', disabled: true },
        { label: 'PowerClip', disabled: true },
        { divider: true, label: '' },
        { label: 'Clone Effect', disabled: true },
        { label: 'Copy Effect', disabled: true },
      ],
    },
    {
      id: 'cut',
      label: 'Cut',
      items: [
        { label: 'Generate Contour Cutline', shortcut: 'C', action: onContour },
        { label: 'Registration Marks', disabled: true },
        { divider: true, label: '' },
        { label: 'True-Shape Nest...', action: onNest },
        { label: 'Cut Path Optimization', disabled: true },
        { divider: true, label: '' },
        { label: 'Plot & Cut Job...', shortcut: 'Ctrl+P', action: onPlotCut },
        { divider: true, label: '' },
        { label: 'Cutter Setup...', action: onCutterSetup },
      ],
    },
    {
      id: 'bitmaps',
      label: 'Bitmaps',
      items: [
        { label: 'Convert to Bitmap...', disabled: true },
        { label: 'Edit Bitmap...', disabled: true },
        { label: 'Crop Bitmap', disabled: true },
        { label: 'Trace Bitmap', disabled: true },
        { divider: true, label: '' },
        { label: 'Mode', disabled: true, submenu: [
          { label: 'Black and White (1-bit)...', disabled: true },
          { label: 'Grayscale (8-bit)...', disabled: true },
          { label: 'Duotone (8-bit)...', disabled: true },
          { label: 'Paletted (8-bit)...', disabled: true },
          { label: 'RGB Color (24-bit)', disabled: true },
          { label: 'Lab Color (24-bit)', disabled: true },
          { label: 'CMYK Color (32-bit)', disabled: true },
        ]},
        { divider: true, label: '' },
        { label: 'Auto Adjust', disabled: true },
        { label: 'Image Correction', disabled: true },
        { divider: true, label: '' },
        { label: 'Blur', disabled: true },
        { label: 'Camera', disabled: true },
        { label: 'Color Transform', disabled: true },
        { label: 'Contour', disabled: true },
        { label: 'Creative', disabled: true },
        { label: 'Distort', disabled: true },
        { label: 'Noise', disabled: true },
        { label: 'Sharpen', disabled: true },
        { label: 'Soften', disabled: true },
      ],
    },
    {
      id: 'text',
      label: 'Text',
      items: [
        { label: 'Edit Text...', shortcut: 'Ctrl+Shift+T', disabled: true },
        { label: 'Insert Symbol Character...', disabled: true },
        { label: 'Insert Barcode...', disabled: true },
        { label: 'Insert QR Code...', disabled: true },
        { divider: true, label: '' },
        { label: 'Format Text...', shortcut: 'Ctrl+T', disabled: true },
        { label: 'Text Properties', disabled: true },
        { divider: true, label: '' },
        { label: 'Fit Text to Path', disabled: true },
        { label: 'Fit Text to Frame', disabled: true },
        { label: 'Fit Path to Text', disabled: true },
        { divider: true, label: '' },
        { label: 'Writing Tools', disabled: true, submenu: [
          { label: 'Spell Check...', disabled: true },
          { label: 'Thesaurus...', disabled: true },
          { label: 'Grammar...', disabled: true },
          { label: 'Language...', disabled: true },
        ]},
        { divider: true, label: '' },
        { label: 'Change Case...', disabled: true },
        { label: 'Convert to Artistic Text', disabled: true },
        { label: 'Convert to Paragraph Text', disabled: true },
        { divider: true, label: '' },
        { label: 'Text Statistics...', disabled: true },
      ],
    },
    {
      id: 'table',
      label: 'Table',
      items: [
        { label: 'Create New Table...', disabled: true },
        { divider: true, label: '' },
        { label: 'Insert', disabled: true },
        { label: 'Delete', disabled: true },
        { label: 'Select', disabled: true },
        { divider: true, label: '' },
        { label: 'Merge Cells', disabled: true },
        { label: 'Split Cells', disabled: true },
        { divider: true, label: '' },
        { label: 'Table Properties...', disabled: true },
        { label: 'Convert Text to Table', disabled: true },
        { label: 'Convert Table to Text', disabled: true },
      ],
    },
    {
      id: 'tools',
      label: 'Tools',
      items: [
        { label: 'Options...', shortcut: 'Ctrl+J', action: onPreferences },
        { label: 'Customization...', disabled: true },
        { divider: true, label: '' },
        { label: 'Color Styles...', disabled: true },
        { label: 'Color Palettes', disabled: true },
        { label: 'Object Styles...', disabled: true },
        { divider: true, label: '' },
        { label: 'Macro', disabled: true, submenu: [
          { label: 'Macro Manager...', disabled: true },
          { label: 'Run Macro...', disabled: true },
          { label: 'Record Macro...', disabled: true },
          { label: 'Stop Recording', disabled: true },
        ]},
        { divider: true, label: '' },
        { label: 'Scripts', disabled: true },
        { label: 'Python', disabled: true },
        { divider: true, label: '' },
        { label: 'Save Settings as Default', disabled: true },
        { label: 'Reset Settings to Default', disabled: true },
      ],
    },
    {
      id: 'windows',
      label: 'Windows',
      items: [
        { label: 'New Window', disabled: true },
        { label: 'Cascade', disabled: true },
        { label: 'Tile Horizontally', disabled: true },
        { label: 'Tile Vertically', disabled: true },
        { label: 'Close All', disabled: true },
        { divider: true, label: '' },
        { label: 'Dockers', disabled: true, submenu: [
          { label: 'Object Manager', disabled: true },
          { label: 'Object Properties', disabled: true },
          { label: 'Color Palette', disabled: true },
          { label: 'Pen', disabled: true },
          { label: 'Transform', disabled: true },
          { label: 'Align and Distribute', disabled: true },
        ]},
        { label: 'Toolbars', disabled: true },
        { divider: true, label: '' },
        { label: 'Color Palettes', disabled: true },
        { divider: true, label: '' },
        { label: 'Next Window', disabled: true },
        { label: 'Cascade All', disabled: true },
        { divider: true, label: '' },
      ],
    },
    {
      id: 'help',
      label: 'Help',
      items: [
        { label: 'PlotSync Help', shortcut: 'F1', disabled: true },
        { label: 'User Guide...', disabled: true },
        { divider: true, label: '' },
        { label: 'What\'s This?', shortcut: 'Shift+F1', disabled: true },
        { label: 'Context Help', shortcut: 'Ctrl+F1', disabled: true },
        { divider: true, label: '' },
        { label: 'PlotSync on the Web', disabled: true },
        { label: 'Product Updates', disabled: true },
        { label: 'Membership...', disabled: true },
        { divider: true, label: '' },
        { label: 'Customer Support', disabled: true },
        { label: 'Technical Support', disabled: true },
        { divider: true, label: '' },
        { label: 'About PlotSync...', disabled: true },
      ],
    },
  ];

  // Close menu on click outside
  useEffect(() => {
    if (!openMenu) return;
    const handler = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.ps-menu-bar')) setOpenMenu(null);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [openMenu]);

  const handleMenuClick = useCallback((id: string) => {
    setOpenMenu((prev) => (prev === id ? null : id));
    setOpenSubmenu(null);
  }, []);

  const handleMenuHover = useCallback((id: string) => {
    if (openMenu) {
      setOpenMenu(id);
      setOpenSubmenu(null);
    }
  }, [openMenu]);

  const renderable = (item: MenuItem) => !item.disabled && (Boolean(item.divider) || Boolean(item.action) || Boolean(item.submenu?.some((subitem) => !subitem.disabled && (subitem.action || subitem.submenu))));

  return (
    <div className="ps-menu-bar" ref={menuBarRef}>
      {menus.map((menu) => (
        <div key={menu.id} className="ps-menu-item-wrap">
          <button
            className={`ps-menu-trigger${openMenu === menu.id ? ' open' : ''}`}
            onClick={() => handleMenuClick(menu.id)}
            onMouseEnter={() => handleMenuHover(menu.id)}
          >
            {menu.label}
          </button>
          {openMenu === menu.id && (
            <div className="ps-menu-dropdown">
              {menu.items.filter(renderable).map((item, i) =>
                item.divider ? (
                  <div key={i} className="ps-menu-divider" />
                ) : (
                  <React.Fragment key={i}>
                    <button
                      className="ps-menu-entry"
                      aria-haspopup={item.submenu ? 'menu' : undefined}
                      aria-expanded={item.submenu ? openSubmenu === `${menu.id}:${i}` : undefined}
                      onClick={() => {
                        if (item.submenu) {
                          setOpenSubmenu((current) => current === `${menu.id}:${i}` ? null : `${menu.id}:${i}`);
                          return;
                        }
                        item.action?.();
                        setOpenMenu(null);
                      }}
                    >
                      <span>{item.label}{item.submenu && <span className="ps-menu-submenu-arrow">›</span>}</span>
                      {item.shortcut && <span className="ps-menu-shortcut">{item.shortcut}</span>}
                    </button>
                    {item.submenu && openSubmenu === `${menu.id}:${i}` && (
                      <div className="ps-menu-submenu" role="menu">
                        {item.submenu.filter(renderable).map((subitem, subindex) => subitem.divider ? (
                          <div key={subindex} className="ps-menu-divider" />
                        ) : (
                          <button key={subindex} type="button" className="ps-menu-entry" role="menuitem" onClick={() => { subitem.action?.(); setOpenMenu(null); setOpenSubmenu(null); }}>
                            <span>{subitem.label}</span>
                            {subitem.shortcut && <span className="ps-menu-shortcut">{subitem.shortcut}</span>}
                          </button>
                        ))}
                      </div>
                    )}
                  </React.Fragment>
                )
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ── Clipboard helpers ──────────────────────────────────────────────────────

let _clipboard: ReturnType<typeof JSON.parse> | null = null;

function copyToClipboard(shapes: ReturnType<typeof useCanvasStore.getState>['shapes'], ids: string[]) {
  const selected = shapes.filter((s) => ids.includes(s.id));
  _clipboard = JSON.parse(JSON.stringify(selected));
}

function pasteFromClipboard(get: typeof useCanvasStore.getState) {
  if (!_clipboard) return;
  get().pushUndo();
  const newIds: string[] = [];
  for (const data of _clipboard) {
    const id = `shape-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    newIds.push(id);
    get().addShape({ ...data, id, x: data.x + 20, y: data.y + 20 });
  }
  get().selectShapes(newIds);
}

// ── SVG Export ─────────────────────────────────────────────────────────────

function exportSVG(shapes: ReturnType<typeof useCanvasStore.getState>['shapes']) {
  const pathToSvgD = (shape: { pathSegments: Array<{ anchor: { x: number; y: number }; handleOut: { x: number; y: number } | null; handleIn: { x: number; y: number } | null }>; points: Array<{ x: number; y: number }>; closed: boolean }) => {
    const segs = shape.pathSegments;
    if (segs.length === 0) {
      return shape.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
    }
    const parts: string[] = [];
    for (let i = 0; i < segs.length; i++) {
      const curr = segs[i]!;
      const next = segs[(i + 1) % segs.length];
      if (i === 0) parts.push(`M${curr.anchor.x},${curr.anchor.y}`);
      if (curr.handleOut && next) {
        parts.push(`C${curr.handleOut.x},${curr.handleOut.y} ${next.handleIn?.x ?? next.anchor.x},${next.handleIn?.y ?? next.anchor.y} ${next.anchor.x},${next.anchor.y}`);
      } else if (next) {
        parts.push(`L${next.anchor.x},${next.anchor.y}`);
      }
    }
    if (shape.closed) parts.push('Z');
    return parts.join(' ');
  };

  let svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 560">\n';
  for (const shape of shapes) {
    const opacity = shape.opacity !== 1 ? ` opacity="${shape.opacity}"` : '';
    if (shape.type === 'rect') {
      svg += `  <rect x="${shape.x}" y="${shape.y}" width="${shape.width}" height="${shape.height}" stroke="${shape.stroke}" fill="${shape.fill}" stroke-width="${shape.strokeWidth}"${opacity} />\n`;
    } else if (shape.type === 'ellipse') {
      svg += `  <ellipse cx="${shape.x + shape.width / 2}" cy="${shape.y + shape.height / 2}" rx="${shape.width / 2}" ry="${shape.height / 2}" stroke="${shape.stroke}" fill="${shape.fill}" stroke-width="${shape.strokeWidth}"${opacity} />\n`;
    } else if (shape.type === 'line' && shape.points.length === 2) {
      svg += `  <line x1="${shape.points[0]!.x}" y1="${shape.points[0]!.y}" x2="${shape.points[1]!.x}" y2="${shape.points[1]!.y}" stroke="${shape.stroke}" stroke-width="${shape.strokeWidth}"${opacity} />\n`;
    } else if (shape.type === 'path') {
      const d = pathToSvgD(shape);
      svg += `  <path d="${d}" stroke="${shape.stroke}" fill="${shape.fill}" stroke-width="${shape.strokeWidth}"${opacity} />\n`;
    } else if (shape.type === 'text') {
      svg += `  <text x="${shape.x}" y="${shape.y + shape.height}" font-size="${shape.fontSize}" font-family="${shape.fontFamily}" fill="${shape.fill}"${opacity}>${shape.text}</text>\n`;
    }
  }
  svg += '</svg>';

  const blob = new Blob([svg], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'plotsync-export.svg';
  a.click();
  URL.revokeObjectURL(url);
}
