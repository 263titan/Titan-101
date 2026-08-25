import React, { useState, useRef } from 'react';
import { engineBridge } from '../engine/engine-bridge.js';
import { useCanvasStore } from '../store/canvas-store.js';
import { Sliders } from 'lucide-react';

export const ContourDialog: React.FC<{ visible?: boolean; onClose: () => void }> = ({ visible, onClose }) => {
  const [threshold, setThreshold] = useState<number>(128);
  const [padding, setPadding] = useState<number>(2);
  const [isProcessing, setIsProcessing] = useState(false);
  const addShape = useCanvasStore((s) => s.addShape);
  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const shapes = useCanvasStore((s) => s.shapes);

  if (!visible) return null;

  const handleTraceContour = async () => {
    const activeShape = shapes.find((s) => selectedIds.includes(s.id));
    if (!activeShape || activeShape.type !== 'image' || !activeShape.asset?.dataUrl) return;

    setIsProcessing(true);

    try {
      // 1. Offscreen canvas rendering to extract ImageData
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = activeShape.asset.dataUrl;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      });

      const offscreen = document.createElement('canvas');
      offscreen.width = img.naturalWidth;
      offscreen.height = img.naturalHeight;
      const ctx = offscreen.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, offscreen.width, offscreen.height);

      // 2. Pass pixel buffer to native contour detector
      const contourPoints = await engineBridge.detectContour(imageData, threshold);

      if (contourPoints && contourPoints.length > 0) {
        // 3. Commit cut path shape to canvas store
        addShape({
          id: `contour-${Date.now()}`,
          type: 'path',
          layerId: activeShape.layerId || useCanvasStore.getState().layers[0]?.id || 'layer-1',
          x: activeShape.x - padding,
          y: activeShape.y - padding,
          width: offscreen.width + padding * 2,
          height: offscreen.height + padding * 2,
          rotation: 0,
          points: contourPoints,
          pathSegments: contourPoints.map((p) => ({ anchor: p, handleIn: null, handleOut: null })),
          closed: true,
          text: '',
          fontSize: 14,
          fontFamily: 'Inter, sans-serif',
          stroke: '#ef4444', // Red cut line
          strokeWidth: 1,
          fill: 'none',
          opacity: 1,
          isCutPath: true,
        });
        onClose();
      }
    } catch (err) {
      console.error('Contour extraction failed:', err);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 w-96 shadow-2xl text-slate-200">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
          <div className="flex items-center gap-2 font-semibold">
            <Sliders className="w-4 h-4 text-cyan-400" />
            <span>Image Contour Detector</span>
          </div>
        </div>

        <div className="space-y-4 text-xs">
          <div>
            <div className="flex justify-between mb-1.5 font-medium text-slate-300">
              <span>Luminance Threshold</span>
              <span className="font-mono text-cyan-400">{threshold}</span>
            </div>
            <input
              type="range"
              min="0"
              max="255"
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-full accent-cyan-400 bg-slate-800 rounded h-1.5"
            />
          </div>

          <div>
            <div className="flex justify-between mb-1.5 font-medium text-slate-300">
              <span>Blade Offset / Padding (mm)</span>
              <span className="font-mono text-cyan-400">{padding}mm</span>
            </div>
            <input
              type="number"
              value={padding}
              onChange={(e) => setPadding(Number(e.target.value))}
              className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1 text-slate-200 font-mono"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-6 pt-3 border-t border-slate-800">
          <button
            onClick={onClose}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded font-medium text-xs transition"
          >
            Cancel
          </button>
          <button
            onClick={handleTraceContour}
            disabled={isProcessing}
            className="px-4 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold rounded text-xs transition disabled:opacity-50"
          >
            {isProcessing ? 'Tracing...' : 'Generate Cut Path'}
          </button>
        </div>
      </div>
    </div>
  );
};
