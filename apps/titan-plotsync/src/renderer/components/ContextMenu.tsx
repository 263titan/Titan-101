// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Context Menu
// Right-click context menu for canvas operations. Replaces the browser
// default context menu with a production-quality Titan-styled menu.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useRef } from 'react';
import { useCanvasStore } from '../store/canvas-store.js';

interface MenuItem {
  label: string;
  shortcut?: string;
  action?: () => void;
  divider?: boolean;
  disabled?: boolean;
}

interface Props {
  visible: boolean;
  x: number;
  y: number;
  onClose: () => void;
}

export const ContextMenu: React.FC<Props> = ({ visible, x, y, onClose }) => {
  const menuRef = useRef<HTMLDivElement>(null);

  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const shapes = useCanvasStore((s) => s.shapes);
  const copySelected = useCanvasStore((s) => s.copySelected);
  const cutSelected = useCanvasStore((s) => s.cutSelected);
  const paste = useCanvasStore((s) => s.paste);
  const clipboard = useCanvasStore((s) => s.clipboard);
  const duplicateSelected = useCanvasStore((s) => s.duplicateSelected);
  const removeShapes = useCanvasStore((s) => s.removeShapes);
  const groupSelected = useCanvasStore((s) => s.groupSelected);
  const ungroupSelected = useCanvasStore((s) => s.ungroupSelected);
  const bringToFront = useCanvasStore((s) => s.bringToFront);
  const sendToBack = useCanvasStore((s) => s.sendToBack);
  const bringForward = useCanvasStore((s) => s.bringForward);
  const sendBackward = useCanvasStore((s) => s.sendBackward);
  const pushUndo = useCanvasStore((s) => s.pushUndo);
  const toggleSnapToGrid = useCanvasStore((s) => s.toggleSnapToGrid);
  const snapToGrid = useCanvasStore((s) => s.snapToGrid);
  const setTool = useCanvasStore((s) => s.setTool);
  const selectAll = useCanvasStore((s) => s.selectShapes);

  const hasSelection = selectedIds.length > 0;
  const hasMultiple = selectedIds.length >= 2;
  const isGroup = selectedIds.length === 1 && shapes.find((sh) => sh.id === selectedIds[0])?.type === 'group';

  const items: MenuItem[] = React.useMemo(() => [
    { label: 'Cut', shortcut: 'Ctrl+X', action: cutSelected, disabled: !hasSelection },
    { label: 'Copy', shortcut: 'Ctrl+C', action: copySelected, disabled: !hasSelection },
    { label: 'Paste', shortcut: 'Ctrl+V', action: paste, disabled: clipboard.length === 0 },
    { label: 'Duplicate', shortcut: 'Ctrl+D', action: duplicateSelected, disabled: !hasSelection },
    { label: '', divider: true },
    { label: 'Delete', shortcut: 'Del', action: () => { if (hasSelection) { pushUndo(); removeShapes(selectedIds); } }, disabled: !hasSelection },
    { label: '', divider: true },
    { label: 'Group', shortcut: 'Ctrl+G', action: groupSelected, disabled: !hasMultiple },
    { label: 'Ungroup', shortcut: 'Ctrl+Shift+G', action: ungroupSelected, disabled: !isGroup },
    { label: '', divider: true },
    { label: 'Bring to Front', shortcut: '', action: () => { if (selectedIds[0]) bringToFront(selectedIds[0]); }, disabled: !hasSelection },
    { label: 'Bring Forward', shortcut: '', action: () => { if (selectedIds[0]) bringForward(selectedIds[0]); }, disabled: !hasSelection },
    { label: 'Send Backward', shortcut: '', action: () => { if (selectedIds[0]) sendBackward(selectedIds[0]); }, disabled: !hasSelection },
    { label: 'Send to Back', shortcut: '', action: () => { if (selectedIds[0]) sendToBack(selectedIds[0]); }, disabled: !hasSelection },
    { label: '', divider: true },
    { label: 'Select All', shortcut: 'Ctrl+A', action: () => { selectAll(shapes.map((sh) => sh.id)); } },
    { label: snapToGrid ? 'Snap to Grid: ON' : 'Snap to Grid: OFF', shortcut: '', action: toggleSnapToGrid },
    { label: '', divider: true },
    { label: 'Hand Tool', shortcut: 'H', action: () => { setTool('hand'); onClose(); } },
    { label: 'Zoom Tool', shortcut: 'Z', action: () => { setTool('zoom'); onClose(); } },
  ], [hasSelection, hasMultiple, isGroup, clipboard.length, selectedIds, shapes, snapToGrid,
    cutSelected, copySelected, paste, duplicateSelected, removeShapes, pushUndo,
    groupSelected, ungroupSelected, bringToFront, bringForward, sendBackward, sendToBack,
    selectAll, toggleSnapToGrid, setTool, onClose]);

  // Close on click outside
  useEffect(() => {
    if (!visible) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [visible, onClose]);

  // Close on Escape
  useEffect(() => {
    if (!visible) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [visible, onClose]);

  if (!visible) return null;

  const visibleItems = items.filter((item, index) => {
    if (item.disabled) return false;
    if (!item.divider) return true;
    const previous = items.slice(0, index).reverse().find((candidate) => !candidate.divider && !candidate.disabled);
    const next = items.slice(index + 1).find((candidate) => !candidate.divider && !candidate.disabled);
    return Boolean(previous && next);
  });

  return (
    <div
      ref={menuRef}
      className="ps-context-menu"
      style={{ left: x, top: y }}
    >
      {visibleItems.map((item, i) => {
        if (item.divider) {
          return <div key={`div-${i}`} className="ps-context-menu-divider" />;
        }
        return (
          <button
            key={item.label}
            className={`ps-context-menu-item ${item.disabled ? 'ps-context-menu-item--disabled' : ''}`}
            onClick={() => {
              if (item.disabled) return;
              item.action?.();
              onClose();
            }}
            disabled={item.disabled}
          >
            <span>{item.label}</span>
            {item.shortcut && <span className="ps-context-menu-shortcut">{item.shortcut}</span>}
          </button>
        );
      })}
    </div>
  );
};
