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

  useEffect(() => { refreshFolders(); }, [refreshFolders]);

  useEffect(() => {
    const api = window.titanPrintsync?.hotfolder;
    if (!api) return;
    const unsubDetect = api.onJobDetected((file) => setDetectedFiles((prev) => [file, ...prev].slice(0, 50)));
    const unsubError = api.onError((err) => setLastError(`${err.folderId}: ${err.error}`));
    return () => { unsubDetect(); unsubError(); };
  }, []);

  const handleMount = async () => {
    const api = window.titanPrintsync?.hotfolder;
    if (!api || !watchPath.trim()) return;
    const result = await api.add(watchPath.trim());
    if (result.success) { setLastError(null); await refreshFolders(); }
    else setLastError(result.message ?? 'Failed to mount folder');
  };

  const handleUnmount = async (folderPath: string) => {
    const api = window.titanPrintsync?.hotfolder;
    if (!api) return;
    await api.remove(folderPath);
    await refreshFolders();
  };

  const styles = {
    input: {
      flex: 1,
      background: 'var(--ps-bg-input)',
      border: '1px solid var(--ps-border)',
      borderRadius: 'var(--ps-radius-sm)',
      padding: '4px 8px',
      fontSize: 11,
      color: 'var(--ps-text)',
      fontFamily: 'var(--ps-mono)',
      outline: 'none',
    },
    btn: {
      padding: '4px 10px',
      background: 'rgba(0,173,128,0.1)',
      border: '1px solid rgba(0,173,128,0.25)',
      color: 'var(--ps-emerald-light)',
      fontSize: 10,
      fontWeight: 700,
      borderRadius: 'var(--ps-radius-sm)',
      cursor: 'pointer',
      fontFamily: 'var(--ps-mono)',
    },
    badge: {
      fontSize: 10,
      fontFamily: 'var(--ps-mono)',
      color: 'var(--ps-text-dim)',
      fontWeight: 700,
      textTransform: 'uppercase' as const,
      letterSpacing: '0.04em',
      marginBottom: 4,
    },
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          type="text"
          value={watchPath}
          onChange={(e) => setWatchPath(e.target.value)}
          placeholder="C:\Production_HotFolder"
          style={styles.input}
        />
        <button onClick={handleMount} style={styles.btn} type="button">MOUNT</button>
      </div>

      {lastError && (
        <div style={{ fontSize: 10, fontFamily: 'var(--ps-mono)', color: '#fc8181', background: 'rgba(229,62,62,0.08)', border: '1px solid rgba(229,62,62,0.2)', borderRadius: 'var(--ps-radius-sm)', padding: '4px 8px' }}>
          {lastError}
        </div>
      )}

      {folders.length > 0 && (
        <div>
          <div style={styles.badge}>Active ({folders.length})</div>
          {folders.map((f) => (
            <div key={f.folderId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(16,24,28,0.4)', border: '1px solid var(--ps-border)', borderRadius: 'var(--ps-radius-sm)', padding: '4px 8px', marginBottom: 4, fontSize: 11, fontFamily: 'var(--ps-mono)' }}>
              <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <span style={{ color: 'var(--ps-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                <span style={{ color: 'var(--ps-text-dim)', fontSize: 10, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.path}</span>
              </div>
              <button onClick={() => handleUnmount(f.path)} style={{ color: 'rgba(229,62,62,0.5)', fontSize: 10, fontWeight: 700, background: 'none', border: 'none', cursor: 'pointer', marginLeft: 8 }} type="button">X</button>
            </div>
          ))}
        </div>
      )}

      {detectedFiles.length > 0 && (
        <div>
          <div style={styles.badge}>Ingested ({detectedFiles.length})</div>
          {detectedFiles.map((f, i) => (
            <div key={`${f.filePath}-${i}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--ps-bg-active)', border: '1px solid var(--ps-border-active)', borderRadius: 'var(--ps-radius-sm)', padding: '4px 8px', marginBottom: 4, fontSize: 11, fontFamily: 'var(--ps-mono)' }}>
              <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <span style={{ color: 'var(--ps-emerald-light)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.fileName}</span>
                <span style={{ color: 'var(--ps-text-dim)', fontSize: 10 }}>{formatBytes(f.fileSizeBytes)}</span>
              </div>
              <span style={{ color: 'var(--ps-emerald)', fontSize: 10, marginLeft: 8 }}>READY</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
