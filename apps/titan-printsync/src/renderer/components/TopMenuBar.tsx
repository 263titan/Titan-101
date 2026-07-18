import { useState } from 'react';
import { useWorkspaceStore } from '../state/useWorkspaceStore.js';
import { useCalibrationStore } from '../store/calibration-store.js';

const MENU_ITEMS = ['File', 'Edit', 'View', 'Nesting', 'Calibration', 'Window', 'Help'] as const;

export function TopMenuBar() {
  const { engineStatus, devices } = useWorkspaceStore();
  const activeCount = devices.filter((d) => d.status === 'printing').length;
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const calibrationActive = useCalibrationStore((s) => s.active);
  const toggleCalibration = useCalibrationStore((s) => s.toggleCalibration);

  return (
    <nav
      className="h-10 bg-slate-900 border-b border-slate-800 flex items-center justify-between px-4 text-xs select-none shrink-0"
      onMouseLeave={() => setOpenMenu(null)}
    >
      <div className="flex items-center gap-6 relative">
        <span className="font-black tracking-wider text-cyan-400 text-[13px]">
          TITAN PRINTSYNC
        </span>
        <div className="flex gap-4 text-slate-400 font-medium">
          {MENU_ITEMS.map((item) => (
            <span
              key={item}
              className="hover:text-slate-100 cursor-pointer transition-colors py-1 relative"
              onMouseEnter={() => item === 'Calibration' && setOpenMenu('Calibration')}
              onClick={() => {
                if (item === 'Calibration') {
                  setOpenMenu(openMenu === 'Calibration' ? null : 'Calibration');
                }
              }}
            >
              {item}
              {openMenu === 'Calibration' && (
                <div className="absolute top-full left-0 mt-1 bg-slate-800 border border-slate-700 rounded-lg shadow-xl py-1 min-w-[160px] z-50">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCalibration();
                      setOpenMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left text-[11px] hover:bg-slate-700 flex items-center gap-2 text-slate-300"
                  >
                    <span className={`material-icons text-[14px] ${calibrationActive ? 'text-emerald-400' : 'text-slate-500'}`}>
                      {calibrationActive ? 'radio_button_checked' : 'radio_button_unchecked'}
                    </span>
                    Calibration Tool
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCalibration();
                      setOpenMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left text-[11px] hover:bg-slate-700 flex items-center gap-2 text-slate-300 border-t border-slate-700 mt-0.5 pt-1.5"
                  >
                    <span className="material-icons text-[14px] text-blue-400">auto_fix_high</span>
                    Ink Optimizer
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCalibration();
                      setOpenMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left text-[11px] hover:bg-slate-700 flex items-center gap-2 text-slate-300 border-t border-slate-700 mt-0.5 pt-1.5"
                  >
                    <span className="material-icons text-[14px] text-purple-400">palette</span>
                    Spectral Gamut
                  </button>
                </div>
              )}
            </span>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-4 font-mono text-[11px] text-slate-500">
        {calibrationActive && (
          <span className="px-2 py-0.5 bg-blue-600/20 text-blue-400 border border-blue-500/30 rounded text-[9px] font-bold">
            CALIBRATION
          </span>
        )}
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-emerald-400 font-bold">{engineStatus}</span>
        </span>
        <span>
          Devices:{' '}
          <span className="text-slate-300 font-bold">
            {activeCount}/{devices.length}
          </span>
        </span>
      </div>
    </nav>
  );
}
