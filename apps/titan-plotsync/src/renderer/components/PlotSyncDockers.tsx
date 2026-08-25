import React from 'react';
import { DockerPanel, PropertiesInspector, type DockerTab } from '@titan/ui';
import { useCanvasStore } from '../store/canvas-store.js';
import { CutterSetupDocker } from './CutterSetupDocker.js';
import { HardwareQueueDocker } from './HardwareQueueDocker.js';
import { AILayoutPanel } from './AILayoutPanel.js';

export function usePlotSyncDockerTabs(): DockerTab[] {
  const selectedIds = useCanvasStore((state) => state.selectedIds);
  const shapes = useCanvasStore((state) => state.shapes);
  const layers = useCanvasStore((state) => state.layers);
  const activeLayerId = useCanvasStore((state) => state.activeLayerId);
  const selected = selectedIds.length === 1 ? shapes.find((shape) => shape.id === selectedIds[0]) : undefined;
  const updateSelectedShapes = useCanvasStore((state) => state.updateSelectedShapes);
  const setActiveLayer = useCanvasStore((state) => state.setActiveLayer);
  const toggleLayerVisibility = useCanvasStore((state) => state.toggleLayerVisibility);
  const addLayer = useCanvasStore((state) => state.addLayer);
  const removeLayer = useCanvasStore((state) => state.removeLayer);

  return [
    {
      id: 'properties',
      label: 'Properties',
      content: (
        <PropertiesInspector
          object={selected ? { x: selected.x, y: selected.y, width: selected.width, height: selected.height, rotation: selected.rotation * 180 / Math.PI, opacity: selected.opacity, fill: selected.fill, stroke: selected.stroke, strokeWidth: selected.strokeWidth } : undefined}
          onChange={(field, value) => updateSelectedShapes({ [field]: field === 'rotation' ? Number(value) * Math.PI / 180 : value } as Parameters<typeof updateSelectedShapes>[0])}
        />
      ),
    },
    {
      id: 'layers',
      label: 'Layers',
      content: (
        <div className="ps-live-layer-docker">
          <DockerPanel title="Document Layers">
            <div style={{ display: 'flex', gap: '4px', marginBottom: '8px', padding: '0 12px' }}>
              <button type="button" onClick={() => addLayer('New Layer')} style={{ flex: 1, padding: '4px', background: 'rgba(255,255,255,0.1)', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}>+ Add</button>
              <button type="button" onClick={() => removeLayer(activeLayerId)} disabled={layers.length <= 1} style={{ flex: 1, padding: '4px', background: 'rgba(255,255,255,0.05)', color: layers.length > 1 ? 'white' : 'rgba(255,255,255,0.3)', border: 'none', borderRadius: '4px', cursor: layers.length > 1 ? 'pointer' : 'default', fontSize: '12px' }}>- Remove</button>
            </div>
            {layers.map((layer) => {
              const count = shapes.filter((shape) => shape.layerId === layer.id).length;
              return (
                <button type="button" key={layer.id} className={`ps-live-layer-row${activeLayerId === layer.id ? ' active' : ''}`} onClick={() => setActiveLayer(layer.id)}>
                  <span className="ps-live-layer-swatch" style={{ background: layer.color }} />
                  <span className="ps-live-layer-name">{layer.name}</span>
                  <span className="ps-live-layer-count">{count}</span>
                  <span className="ps-live-layer-visibility" role="switch" aria-checked={layer.visible} onClick={(event) => { event.stopPropagation(); toggleLayerVisibility(layer.id); }}>{layer.visible ? '◉' : '○'}</span>
                </button>
              );
            })}
          </DockerPanel>
          <div className="ps-live-layer-summary">{shapes.length} object{shapes.length === 1 ? '' : 's'} · {selectedIds.length} selected</div>
        </div>
      ),
    },
    {
      id: 'cutter-setup',
      label: 'Cutter Setup',
      content: <CutterSetupDocker />,
    },
    {
      id: 'ai-layout',
      label: 'AI Layout',
      content: <AILayoutPanel />,
    },
    {
      id: 'hardware-queue',
      label: 'Queue',
      content: <HardwareQueueDocker />,
    },
  ];
}
