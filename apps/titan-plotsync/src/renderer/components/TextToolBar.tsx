import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useCanvasStore } from '../store/canvas-store.js';
import { textShapeFontSizePx } from '../engine/canvas-operations.js';
import type { TextTypography } from '../engine/canvas-operations.js';

interface FontChoice {
  family: string;
  path: string;
  styleName: string;
  glyphs?: number;
  unitsPerEm?: number;
}

const FALLBACK_FONTS: FontChoice[] = [
  { family: 'Inter, sans-serif', path: '', styleName: 'Regular' },
  { family: 'Arial, sans-serif', path: '', styleName: 'Regular' },
  { family: 'Times New Roman, serif', path: '', styleName: 'Regular' },
  { family: 'Courier New, monospace', path: '', styleName: 'Regular' },
];

const MM_MIN = 1;
const MM_MAX = 500;

const barStyle: React.CSSProperties = {
  position: 'absolute',
  top: 8,
  left: '50%',
  transform: 'translateX(-50%)',
  zIndex: 30,
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '7px 12px',
  background: 'rgba(18, 18, 28, 0.92)',
  border: '1px solid rgba(255,255,255,0.14)',
  borderRadius: 9,
  boxShadow: '0 6px 22px rgba(0,0,0,0.4)',
  backdropFilter: 'blur(6px)',
  flexWrap: 'wrap',
  maxWidth: '94%',
};

const labelStyle: React.CSSProperties = { fontSize: 11, color: '#9aa3b2' };

const inputStyle: React.CSSProperties = {
  width: 58,
  background: '#101018',
  color: '#e8ecf2',
  border: '1px solid #33384a',
  borderRadius: 5,
  padding: '3px 6px',
  fontSize: 12,
};

const selectStyle: React.CSSProperties = {
  maxWidth: 210,
  background: '#101018',
  color: '#e8ecf2',
  border: '1px solid #33384a',
  borderRadius: 5,
  padding: '3px 6px',
  fontSize: 12,
};

const alignBtn = (active: boolean): React.CSSProperties => ({
  background: active ? '#2f6fed' : '#191c26',
  color: active ? '#ffffff' : '#aab2c0',
  border: '1px solid #33384a',
  borderRadius: 5,
  padding: '3px 8px',
  fontSize: 12,
  cursor: 'pointer',
});

export function TextToolBar() {
  const shapes = useCanvasStore((s) => s.shapes);
  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const activeToolId = useCanvasStore((s) => s.activeToolId);
  const updateSelectedTextTypography = useCanvasStore((s) => s.updateSelectedTextTypography);
  const updateSelectedTextContent = useCanvasStore((s) => s.updateSelectedTextContent);

  const selectedText = useMemo(() => {
    if (selectedIds.length !== 1) return null;
    return shapes.find((sh) => sh.id === selectedIds[0] && sh.type === 'text') ?? null;
  }, [shapes, selectedIds]);

  const visible = Boolean(selectedText) || activeToolId === 'text' || activeToolId === 'artistic-text';

  const [fonts, setFonts] = useState<FontChoice[]>(FALLBACK_FONTS);
  const [fontMeta, setFontMeta] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const draftRef = useRef('');

  useEffect(() => {
    let cancelled = false;
    window.titanFonts?.list().then((summaries) => {
      if (cancelled || summaries.length === 0) return;
      setFonts(summaries.map((f) => ({
        family: f.family,
        path: f.absolutePath,
        styleName: f.styleName,
        glyphs: f.glyphs,
        unitsPerEm: f.unitsPerEm,
      })));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    setDraft(selectedText?.text ?? '');
    draftRef.current = selectedText?.text ?? '';
    // Reset the editor draft only when the selection target changes.
  }, [selectedText?.id]);

  if (!visible) return null;

  const typography: Partial<TextTypography> | null = selectedText?.typography ?? null;
  const sizeMm = typography?.fontSizeMm
    ?? (selectedText ? textShapeFontSizePx(selectedText) / (96 / 25.4) : 24 / (96 / 25.4));
  const spacingMm = typography?.letterSpacingMm ?? 0;
  const lineHeight = typography?.lineHeightMultiplier ?? 1;
  const align = typography?.textAlign ?? 'left';

  const commitDraft = () => {
    if (selectedText && draftRef.current !== selectedText.text) {
      updateSelectedTextContent(draftRef.current);
    }
  };

  const handleFontChange = async (family: string) => {
    const choice = fonts.find((f) => f.family === family);
    setFontMeta(null);
    if (selectedText) {
      useCanvasStore.getState().updateShape(selectedText.id, { fontFamily: family });
    }
    if (choice?.path && window.titanFonts) {
      try {
        const parsed = await window.titanFonts.parse(choice.path);
        if ('error' in parsed) {
          setFontMeta(`${choice.styleName} · metadata unavailable`);
        } else {
          setFontMeta(
            `${parsed.styleName} · ${parsed.unitsPerEm ?? '?'} upem · ${parsed.glyphs ?? '?'} glyphs`,
          );
        }
      } catch {
        setFontMeta(`${choice.styleName} · metadata unavailable`);
      }
    }
  };

  const clampNum = (value: number, min: number, max: number) =>
    Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;

  return (
    <div style={barStyle} data-testid="text-tool-bar">
      <span style={labelStyle}>Aa</span>

      <select
        style={selectStyle}
        title="Font family"
        value={selectedText?.fontFamily ?? fonts[0]?.family}
        onChange={(e) => void handleFontChange(e.target.value)}
      >
        {fonts.map((f) => (
          <option key={`${f.family}|${f.path}`} value={f.family}>
            {f.family.split(',')[0]} — {f.styleName}
          </option>
        ))}
      </select>

      <label style={labelStyle} title="Cap height in millimetres — the size that reaches the cutter">
        mm
        <input
          type="number"
          style={{ ...inputStyle, marginLeft: 4 }}
          value={sizeMm.toFixed(1)}
          step={0.5}
          min={MM_MIN}
          max={MM_MAX}
          onChange={(e) =>
            updateSelectedTextTypography({ fontSizeMm: clampNum(parseFloat(e.target.value), MM_MIN, MM_MAX) })}
        />
      </label>

      <label style={labelStyle} title="Letter spacing in millimetres">
        track
        <input
          type="number"
          style={{ ...inputStyle, marginLeft: 4, width: 48 }}
          value={spacingMm.toFixed(2)}
          step={0.05}
          onChange={(e) =>
            updateSelectedTextTypography({ letterSpacingMm: clampNum(parseFloat(e.target.value), -10, 50) })}
        />
      </label>

      <label style={labelStyle} title="Line height multiplier for multi-line text">
        lead
        <input
          type="number"
          style={{ ...inputStyle, marginLeft: 4, width: 48 }}
          value={lineHeight.toFixed(2)}
          step={0.05}
          min={0.5}
          max={4}
          onChange={(e) =>
            updateSelectedTextTypography({ lineHeightMultiplier: clampNum(parseFloat(e.target.value), 0.5, 4) })}
        />
      </label>

      <div style={{ display: 'flex', gap: 3 }}>
        {(['left', 'center', 'right'] as const).map((mode) => (
          <button
            key={mode}
            style={alignBtn(align === mode)}
            onClick={() => updateSelectedTextTypography({ textAlign: mode })}
            title={`Align ${mode}`}
          >
            {mode === 'left' ? '⇤' : mode === 'center' ? '↔' : '⇥'}
          </button>
        ))}
      </div>

      <input
        style={{ ...inputStyle, width: 150 }}
        placeholder={selectedText ? 'Edit text…' : 'Pick text tool, click canvas'}
        disabled={!selectedText}
        value={draft}
        onChange={(e) => { draftRef.current = e.target.value; setDraft(e.target.value); }}
        onBlur={commitDraft}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        title="Text content (commits on Enter or focus loss)"
      />

      {fontMeta && <span style={{ ...labelStyle, fontStyle: 'italic' }}>{fontMeta}</span>}
    </div>
  );
}
