import { useCanvasStore } from '../store/canvas-store.js';
import { useArtworkStore } from '../store/artwork-store.js';

interface Props {
  onBack: () => void;
}

export function LeftSidebar({ onBack }: Props) {
  const zoom = useCanvasStore((s) => s.zoom);
  const setZoom = useCanvasStore((s) => s.setZoom);
  const setPan = useCanvasStore((s) => s.setPan);
  const mediaW = useCanvasStore((s) => s.mediaW);
  const mediaH = useCanvasStore((s) => s.mediaH);
  const tool = useArtworkStore((s) => s.tool);
  const setTool = useArtworkStore((s) => s.setTool);

  const zoomIn = () => setZoom(Math.min(zoom * 1.3, 50));
  const zoomOut = () => setZoom(Math.max(zoom / 1.3, 0.01));
  const fitToView = () => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const fit = Math.min((vw - 400) / (mediaW * 3.779528), (vh - 200) / (mediaH * 3.779528), 1);
    setZoom(fit);
    setPan(
      (vw - mediaW * 3.779528 * fit) / 2,
      (vh - mediaH * 3.779528 * fit) / 2,
    );
  };

  return (
    <div className="ps-left-sidebar-lite">
      <button className="ps-left-tool" onClick={onBack} title="Back to workspace selection" type="button">
        <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 3L5 7l4 4" />
        </svg>
      </button>
      <div className="ps-left-tool-sep" />
      <button className={`ps-left-tool ${tool === 'select' ? 'active' : ''}`} title="Select (1)" type="button" onClick={() => setTool('select')}>
        <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 2l4 11 2-4.5L12.5 6z" />
        </svg>
      </button>
      <button className={`ps-left-tool ${tool === 'pan' ? 'active' : ''}`} title="Pan (2)" type="button" onClick={() => setTool('pan')}>
        <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7.5 1v13M1 7.5h13" />
        </svg>
      </button>
      <button className="ps-left-tool" title="Zoom In" type="button" onClick={zoomIn}>
        <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <circle cx="6.5" cy="6.5" r="4" />
          <path d="M9.5 9.5L13 13" />
          <path d="M6.5 4v5M4 6.5h5" />
        </svg>
      </button>
      <button className="ps-left-tool" title="Zoom Out" type="button" onClick={zoomOut}>
        <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <circle cx="6.5" cy="6.5" r="4" />
          <path d="M9.5 9.5L13 13" />
          <path d="M4 6.5h5" />
        </svg>
      </button>
      <button className="ps-left-tool" title="Fit to View" type="button" onClick={fitToView}>
        <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 4.5V3a.5.5 0 01.5-.5h1.5M10.5 2.5H12a.5.5 0 01.5.5v1.5M12.5 10.5V12a.5.5 0 01-.5.5h-1.5M4.5 12.5H3a.5.5 0 01-.5-.5v-1.5" />
        </svg>
      </button>
    </div>
  );
}
