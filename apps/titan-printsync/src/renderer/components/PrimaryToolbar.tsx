import { useWorkspaceStore } from '../state/useWorkspaceStore.js';
import type { ProductionJobMetadata } from '@titan/ui';

const TOOLBAR_ITEMS = [
  { id: 'nest', label: 'Auto-Nest Batch' },
  { id: 'tiles', label: 'Generate Tiles' },
  { id: 'deltae', label: 'Verify Delta-E Strip' },
  { id: 'calibrate', label: 'Trigger Calibrator' },
  { id: 'spool', label: 'Active Spool' },
] as const;

export function PrimaryToolbar() {
  const { setActiveJob, addJob } = useWorkspaceStore();

  const handleImport = () => {
    const job: ProductionJobMetadata = {
      jobId: `TXT-${Date.now()}`,
      filename: 'Grand_Format_Banner_Mesh_V2.pdf',
      dimensions: { widthMm: 3200, heightMm: 1500 },
      colorSpace: 'DeviceN',
      inkCoverageEstimate: [42.1, 38.5, 12.0, 8.4, 15.2],
      hexCoverage: ['42', '38', '12', '8', '15'],
      status: 'queued',
    };
    setActiveJob(job);
    addJob(job);
  };

  return (
    <section className="h-12 bg-slate-900/60 border-b border-slate-800/80 flex items-center gap-2 px-3 select-none shrink-0">
      <button
        onClick={handleImport}
        className="bg-cyan-950/50 hover:bg-cyan-900/50 border border-cyan-800/40 text-cyan-400 px-3 py-1.5 rounded text-xs font-bold font-mono transition-all flex items-center gap-1.5"
      >
        <span className="text-sm leading-none">+</span> INGEST PDF
      </button>
      <div className="h-4 w-px bg-slate-800 mx-1" />
      {TOOLBAR_ITEMS.map((item) => (
        <button
          key={item.id}
          className="text-slate-400 hover:text-slate-100 hover:bg-slate-800 px-2.5 py-1.5 rounded text-xs font-medium transition-all"
        >
          {item.label}
        </button>
      ))}
    </section>
  );
}
