import { useState, useEffect, useCallback } from 'react';

interface HotFolder {
  folderId: string;
  path: string;
  name: string;
  isActive: boolean;
  autoRip: boolean;
  fileFilter: string[];
  createdAt: string;
}

interface DetectedFile {
  filePath: string;
  fileName: string;
  folderId: string;
  substrateId: string;
  fileSizeBytes: number;
  detectedAt: number;
}

declare global {
  interface Window {
    titanPrintsync?: {
      hotfolder: {
        add: (path: string, opts?: { substrateId?: string; autoRip?: boolean }) => Promise<{ success: boolean; message?: string }>;
        remove: (path: string) => Promise<{ success: boolean }>;
        list: () => Promise<{ folders: HotFolder[] }>;
        onJobDetected: (cb: (data: DetectedFile) => void) => () => void;
        onError: (cb: (data: { folderId: string; error: string }) => void) => () => void;
      };
    };
  }
}

const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
};

export function HotFolderPanel() {
  const [folders, setFolders] = useState<HotFolder[]>([]);
  const [watchPath, setWatchPath] = useState('C:\\Titan_HotFolder');
  const [detectedFiles, setDetectedFiles] = useState<DetectedFile[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);

  const refreshFolders = useCallback(async () => {
    const api = window.titanPrintsync?.hotfolder;
    if (!api) return;
    const result = await api.list();
    setFolders(result.folders);
  }, []);

  useEffect(() => {
    refreshFolders();
  }, [refreshFolders]);

  useEffect(() => {
    const api = window.titanPrintsync?.hotfolder;
    if (!api) return;

    const unsubDetect = api.onJobDetected((file) => {
      setDetectedFiles((prev) => [file, ...prev].slice(0, 50));
    });
    const unsubError = api.onError((err) => {
      setLastError(`${err.folderId}: ${err.error}`);
    });

    return () => {
      unsubDetect();
      unsubError();
    };
  }, []);

  const handleMount = async () => {
    const api = window.titanPrintsync?.hotfolder;
    if (!api || !watchPath.trim()) return;
    const result = await api.add(watchPath.trim());
    if (result.success) {
      setLastError(null);
      await refreshFolders();
    } else {
      setLastError(result.message ?? 'Failed to mount folder');
    }
  };

  const handleUnmount = async (folderPath: string) => {
    const api = window.titanPrintsync?.hotfolder;
    if (!api) return;
    await api.remove(folderPath);
    await refreshFolders();
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Mount control */}
      <div className="flex gap-2">
        <input
          type="text"
          value={watchPath}
          onChange={(e) => setWatchPath(e.target.value)}
          placeholder="C:\Production_HotFolder"
          className="flex-1 bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-200 outline-none focus:border-cyan-600 transition-colors font-mono"
        />
        <button
          onClick={handleMount}
          className="px-3 py-1.5 bg-cyan-950/50 border border-cyan-800/50 text-cyan-400 text-xs font-bold rounded hover:border-cyan-500/60 transition-colors"
        >
          MOUNT
        </button>
      </div>

      {/* Error */}
      {lastError && (
        <div className="text-[10px] font-mono text-red-400 bg-red-950/30 border border-red-900/40 rounded px-2 py-1.5">
          {lastError}
        </div>
      )}

      {/* Active folders */}
      {folders.length > 0 && (
        <div className="flex flex-col gap-1">
          <div className="text-[10px] font-mono text-slate-500 uppercase font-bold">
            Active Watch Folders ({folders.length})
          </div>
          {folders.map((f) => (
            <div
              key={f.folderId}
              className="flex items-center justify-between bg-slate-800/50 border border-slate-700/40 rounded px-2.5 py-1.5 text-[11px] font-mono"
            >
              <div className="flex flex-col min-w-0">
                <span className="text-slate-200 truncate">{f.name}</span>
                <span className="text-slate-500 text-[10px] truncate">{f.path}</span>
              </div>
              <button
                onClick={() => handleUnmount(f.path)}
                className="text-red-500/60 hover:text-red-400 text-[10px] font-bold ml-2 shrink-0 transition-colors"
              >
                UNMOUNT
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Detected files */}
      {detectedFiles.length > 0 && (
        <div className="flex flex-col gap-1">
          <div className="text-[10px] font-mono text-slate-500 uppercase font-bold">
            Ingested Files ({detectedFiles.length})
          </div>
          {detectedFiles.map((f, i) => (
            <div
              key={`${f.filePath}-${i}`}
              className="flex items-center justify-between bg-emerald-950/20 border border-emerald-900/30 rounded px-2.5 py-1.5 text-[11px] font-mono"
            >
              <div className="flex flex-col min-w-0">
                <span className="text-emerald-300 truncate">{f.fileName}</span>
                <span className="text-slate-500 text-[10px]">
                  {formatBytes(f.fileSizeBytes)} | {f.substrateId}
                </span>
              </div>
              <span className="text-emerald-500/60 text-[10px] shrink-0 ml-2">
                READY
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
