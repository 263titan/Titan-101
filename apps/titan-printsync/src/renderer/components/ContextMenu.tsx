import { useEffect, useRef, useCallback } from 'react';
import { useArtworkStore } from '../store/artwork-store.js';

interface ContextMenuItem {
  label: string;
  shortcut?: string;
  action: () => void;
  divider?: boolean;
  disabled?: boolean;
}

interface Props {
  x: number;
  y: number;
  onClose: () => void;
  targetId: string | null;
}

export function ContextMenu({ x, y, onClose, targetId }: Props) {
  const menuRef = useRef<HTMLDivElement>(null);
  const {
    bringToFront, sendToBack, rotateObject90, flipHorizontal,
    centerOnMedia, duplicateSelection, deleteSelection, objects,
  } = useArtworkStore();

  const targetObj = targetId ? objects.find((o) => o.id === targetId) : null;

  const items: ContextMenuItem[] = targetObj
    ? [
        { label: 'Bring to Front', shortcut: 'Ctrl+]', action: () => bringToFront(targetId!) },
        { label: 'Send to Back', shortcut: 'Ctrl+[', action: () => sendToBack(targetId!) },
        { label: '', action: () => {}, divider: true },
        { label: 'Rotate 90° CW', shortcut: 'Ctrl+R', action: () => rotateObject90(targetId!) },
        { label: 'Flip Horizontal', action: () => flipHorizontal(targetId!) },
        { label: '', action: () => {}, divider: true },
        { label: 'Center on Media', action: () => centerOnMedia(targetId!, 1600, 3000) },
        { label: 'Duplicate', shortcut: 'Ctrl+D', action: () => duplicateSelection() },
        { label: '', action: () => {}, divider: true },
        { label: 'Delete', shortcut: 'Del', action: () => deleteSelection() },
      ]
    : [];

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const keyHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handler, true);
    document.addEventListener('keydown', keyHandler);
    return () => {
      document.removeEventListener('mousedown', handler, true);
      document.removeEventListener('keydown', keyHandler);
    };
  }, [onClose]);

  if (items.length === 0) return null;

  const MENU_W = 220;
  const MENU_H = items.length * 30;
  const MARGIN = 8;
  const clampedX = Math.min(x, window.innerWidth - MENU_W - MARGIN);
  const clampedY = Math.min(y, window.innerHeight - MENU_H - MARGIN);

  return (
    <div
      ref={menuRef}
      style={{
        position: 'fixed',
        left: Math.max(MARGIN, clampedX),
        top: Math.max(MARGIN, clampedY),
        zIndex: 10000,
        background: 'rgba(12,17,22,0.96)',
        backdropFilter: 'blur(12px)',
        border: '1px solid rgba(38,52,58,0.6)',
        borderRadius: 6,
        padding: '4px 0',
        minWidth: 200,
        boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
        fontFamily: 'var(--ps-font)',
        fontSize: 12,
      }}
    >
      {items.map((item, i) =>
        item.divider ? (
          <div
            key={i}
            style={{
              height: 1,
              background: 'rgba(38,52,58,0.5)',
              margin: '4px 8px',
            }}
          />
        ) : (
          <button
            key={i}
            type="button"
            disabled={item.disabled}
            onClick={() => {
              item.action();
              onClose();
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
              padding: '6px 12px',
              background: 'transparent',
              border: 'none',
              color: item.disabled ? 'var(--ps-text-dim)' : 'var(--ps-text)',
              cursor: item.disabled ? 'not-allowed' : 'pointer',
              fontSize: 12,
              fontFamily: 'inherit',
              textAlign: 'left',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(0,173,128,0.1)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent';
            }}
          >
            <span>{item.label}</span>
            {item.shortcut && (
              <span style={{ color: 'var(--ps-text-dim)', fontSize: 11, marginLeft: 24 }}>
                {item.shortcut}
              </span>
            )}
          </button>
        ),
      )}
    </div>
  );
}
