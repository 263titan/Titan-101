import { useWorkspaceStore } from '../state/useWorkspaceStore.js';

const LOG_ENTRY_STYLES: Record<string, string> = {
  info: 'text-slate-400',
  warn: 'text-yellow-500',
  error: 'text-red-400',
  success: 'text-cyan-400',
};

const INITIAL_LOG = [
  '> Driver initialisation string mapping: virtual fallback registry listening successfully.',
  '> Calculated color gamut volume intersection match: 98.42% of target ISO Coated v2 profile space mapped safely.',
  '> Vulkan GPU render pipeline: tile batch stage ready. Awaiting production assets.',
  '> Network spooler connection pool: 3/3 printers responding on subnet 192.168.1.x',
];

export function BottomPanel() {
  const { panels, telemetryLog, togglePanel } = useWorkspaceStore();
  const panel = panels.find((p) => p.id === 'color-management');
  if (!panel?.isVisible) return null;

  const entries = telemetryLog.length > 0 ? telemetryLog : INITIAL_LOG.map((message, i) => ({
    timestamp: Date.now() - (INITIAL_LOG.length - i) * 1000,
    level: 'info' as const,
    message,
    source: 'system',
  }));

  return (
    <footer className="h-32 bg-slate-900 border-t border-slate-800 p-3 font-mono text-xs overflow-y-auto shadow-inner shrink-0">
      <div className="flex justify-between items-center text-[10px] text-slate-500 border-b border-slate-800 pb-1.5 mb-2">
        <span>COLORVISION SPECTRUM TELEMETRY BUFFER</span>
        <button
          onClick={() => togglePanel('color-management')}
          className="text-cyan-500 cursor-pointer hover:underline"
        >
          [HIDE]
        </button>
      </div>
      <div className="text-[11px] space-y-0.5">
        {entries.map((entry, i) => (
          <p key={i} className={LOG_ENTRY_STYLES[entry.level] ?? 'text-slate-400'}>
            {entry.message}
          </p>
        ))}
      </div>
    </footer>
  );
}
