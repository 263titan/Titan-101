import React, { useMemo } from 'react';
import { DockerPanel } from '@titan/ui';
import { useCanvasStore } from '../store/canvas-store.js';
import { analyzeLayout } from '../engine/ai-layout-engine.js';

export function AILayoutPanel() {
  const shapes = useCanvasStore((state) => state.shapes);
  const selectShapes = useCanvasStore((state) => state.selectShapes);

  // Compute hints
  const hints = useMemo(() => analyzeLayout(shapes), [shapes]);

  if (hints.length === 0) {
    return (
      <div className="ps-ai-layout-panel" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <DockerPanel title="AI Layout Hints">
          <div style={{ color: 'rgba(255,255,255,0.4)', fontStyle: 'italic', fontSize: '12px', textAlign: 'center', padding: '16px 0' }}>
            No layout suggestions at this time.
          </div>
        </DockerPanel>
      </div>
    );
  }

  return (
    <div className="ps-ai-layout-panel" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <DockerPanel title="AI Layout Hints">
        <div style={{ padding: '0 12px 12px 12px' }}>
          {hints.map((hint) => {
            const isWarning = hint.severity === 'warning';
            const isSuggestion = hint.severity === 'suggestion';
            const borderColor = isWarning ? 'rgba(245, 158, 11, 0.5)' : (isSuggestion ? 'rgba(59, 130, 246, 0.5)' : 'rgba(255, 255, 255, 0.1)');
            const bgColor = isWarning ? 'rgba(245, 158, 11, 0.05)' : (isSuggestion ? 'rgba(59, 130, 246, 0.05)' : 'rgba(255, 255, 255, 0.02)');
            const iconColor = isWarning ? '#f59e0b' : (isSuggestion ? '#3b82f6' : '#9ca3af');

            return (
              <div 
                key={hint.hintId}
                style={{
                  border: `1px solid ${borderColor}`,
                  background: bgColor,
                  borderRadius: '6px',
                  padding: '10px',
                  marginBottom: '8px',
                  cursor: 'pointer',
                  transition: 'background 0.2s'
                }}
                onClick={() => selectShapes(hint.affectedShapeIds)}
                onMouseOver={(e) => e.currentTarget.style.background = isWarning ? 'rgba(245, 158, 11, 0.1)' : (isSuggestion ? 'rgba(59, 130, 246, 0.1)' : 'rgba(255, 255, 255, 0.05)')}
                onMouseOut={(e) => e.currentTarget.style.background = bgColor}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                  <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: iconColor }}></div>
                  <strong style={{ fontSize: '13px', color: 'white' }}>{hint.title}</strong>
                </div>
                <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.7)', marginBottom: '8px', lineHeight: '1.4' }}>
                  {hint.description}
                </div>
                <div style={{ fontSize: '11px', color: iconColor, fontWeight: 600 }}>
                  ↳ {hint.suggestedAction}
                </div>
              </div>
            );
          })}
        </div>
      </DockerPanel>
    </div>
  );
}
