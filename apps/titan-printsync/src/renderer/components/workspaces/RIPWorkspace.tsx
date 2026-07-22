import { useState, useCallback, useRef } from 'react';
import { WorkspaceShell } from '../WorkspaceShell.js';
import { HotFolderPanel } from '../HotFolderPanel.js';
import { TruePathPanel } from '../TruePathPanel.js';
import { ArcInterpolationPanel } from '../ArcInterpolationPanel.js';
import { InkCostAnalyticsPanel } from '../InkCostAnalyticsPanel.js';
import { DaemonMonitorPanel } from '../DaemonMonitorPanel.js';
import { PrinterFleetPanel } from '../PrinterFleetPanel.js';
import { RipColorInspectorPanel } from '../RipColorInspectorPanel.js';
import { JobSpoolerQueue } from '../JobSpoolerQueue.js';
import { ProductionCanvas } from '../ProductionCanvas.js';
import { LeftSidebar } from '../LeftSidebar.js';
import { CalibrationTool } from '../calibration/CalibrationTool.js';
import { useWorkspaceStore } from '../../state/useWorkspaceStore.js';
import { useCalibrationStore } from '../../store/calibration-store.js';
import { useArtworkIngest, type IngestResult } from '../../hooks/useArtworkIngest.js';
import { PlusIcon, StatusBarContent } from './workspace-shared.js';
import { RightDockerPanel, QueueIcon, PrinterIcon, ColorIcon, FolderIcon, PathIcon, ArcIcon, DollarIcon, TerminalIcon } from '../RightDockerPanel.js';
import { PropertiesStrip } from '../PropertiesStrip.js';
import { WorkspaceStrip } from '../WorkspaceStrip.js';
import { ProgressBar } from '../ProgressBar.js';
import { ProgressTracker } from '../../lib/ProgressTracker.js';
import type { TileProgress } from '../InfinitePrintCanvas.js';

type IngestState = 'idle' | 'probing' | 'thumbnail' | 'streaming' | 'complete';

interface Props { onBack: () => void }

export function RIPWorkspace({ onBack }: Props) {
  const { devices, jobQueue, togglePanel, panels, activeJob, addJob, setActiveJob } = useWorkspaceStore();
  const calibrationActive = useCalibrationStore((s) => s.active);
  const engineStatus = useWorkspaceStore((s) => s.engineStatus);
  const activeCount = devices.filter((d) => d.status === 'printing').length;
  const { selectAndIngest } = useArtworkIngest();
  const [artwork, setArtwork] = useState<IngestResult | null>(null);
  const [ingesting, setIngesting] = useState(false);
  const [rightDockerCollapsed, setRightDockerCollapsed] = useState(false);

  const [ingestState, setIngestState] = useState<IngestState>('idle');
  const [tileProgress, setTileProgress] = useState<TileProgress>({ loaded: 0, total: 0 });
  const [speedText, setSpeedText] = useState('—');
  const [etaText, setEtaText] = useState('');
  const trackerRef = useRef(new ProgressTracker());

  const isProgressVisible = ingestState !== 'idle' && ingestState !== 'complete';

  const statusTextMap: Record<IngestState, string> = {
    idle: '',
    probing: 'Reading file header…',
    thumbnail: 'Decoding preview…',
    streaming: 'Streaming tiles…',
    complete: 'Artwork loaded',
  };

  const handleProgressUpdate = useCallback((progress: TileProgress) => {
    setTileProgress(progress);

    if (progress.total === 0) return;

    const tracker = trackerRef.current;
    const { speedStr, etaStr } = tracker.update(progress.loaded, progress.total);
    setSpeedText(speedStr);
    setEtaText(etaStr);

    if (progress.loaded >= progress.total && progress.total > 0) {
      setIngestState('complete');
      setTimeout(() => setIngestState('idle'), 800);
    }
  }, []);

  const handleIngest = useCallback(async () => {
    if (ingesting) return;
    setIngesting(true);
    setTileProgress({ loaded: 0, total: 0 });

    try {
      const result = await selectAndIngest();

      if (!result) {
        setIngestState('idle');
        return;
      }

      trackerRef.current.reset();
      setIngestState('probing');

      const filename = result.filePath.split(/[/\\]/).pop() ?? 'artwork';

      setIngestState('streaming');
      setArtwork(result);

      addJob({
        jobId: `job-${Date.now()}`,
        filename,
        dimensions: { widthMm: result.header.physicalWidthMm, heightMm: result.header.physicalHeightMm },
        colorSpace: 'CMYK', status: 'queued', inkMl: 0, substrate: '', copies: 1, addedAt: Date.now(),
      });
      setActiveJob({
        jobId: `job-${Date.now()}`,
        filename,
        dimensions: { widthMm: result.header.physicalWidthMm, heightMm: result.header.physicalHeightMm },
        colorSpace: 'CMYK', status: 'queued', inkMl: 0, substrate: '', copies: 1, addedAt: Date.now(),
      });
    } catch (err) {
      console.error('[RIPWorkspace] Ingestion failed:', err);
      setIngestState('idle');
    } finally {
      setIngesting(false);
    }
  }, [selectAndIngest, ingesting, addJob, setActiveJob]);

  const tabs = [
    { id: 'queue', label: 'Queue', description: 'Active job, progress, and queue controls', icon: <QueueIcon /> },
    { id: 'printer', label: 'Printer', description: 'Printer fleet and media telemetry', icon: <PrinterIcon /> },
    { id: 'color', label: 'Color', description: 'Color inspector and workpiece properties', icon: <ColorIcon /> },
    { id: 'hotfolders', label: 'Hot Folders', description: 'Hot folder watch directories', icon: <FolderIcon /> },
    { id: 'cutpath', label: 'Cut Path', description: 'TruePath contour cut path', icon: <PathIcon /> },
    { id: 'arc', label: 'Arc', description: 'Arc interpolation settings', icon: <ArcIcon /> },
    { id: 'inkcost', label: 'Ink Cost', description: 'Ink cost analytics', icon: <DollarIcon /> },
    { id: 'daemon', label: 'Daemon', description: 'Daemon process monitor', icon: <TerminalIcon /> },
  ];

  const rightDocker = (
    <RightDockerPanel
      tabs={tabs}
      defaultTab="queue"
      collapsed={rightDockerCollapsed}
      onToggleCollapse={() => setRightDockerCollapsed((v) => !v)}
      renderTab={(tabId) => {
        switch (tabId) {
          case 'queue':
            return (
              <>
                <JobSpoolerQueue />
                {jobQueue.length > 0 && (
                  <div className="ps-docker-section">
                    <div className="ps-docker-header">Queue ({jobQueue.length})</div>
                    <div className="ps-docker-body">
                      {jobQueue.map((j) => (
                        <div key={j.jobId} className="ps-docker-item">
                          <span className="ps-docker-item-label">{j.filename}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            );
          case 'printer':
            return (
              <div className="ps-docker-section">
                <div className="ps-docker-header" onClick={() => togglePanel('media-pools')}>Printer Fleet</div>
                <div className="ps-docker-body">
                  <PrinterFleetPanel />
                </div>
              </div>
            );
          case 'color':
            return <RipColorInspectorPanel />;
          case 'hotfolders':
            return (
              <div className="ps-docker-section">
                <div className="ps-docker-header">Hot Folders</div>
                <div className="ps-docker-body"><HotFolderPanel /></div>
              </div>
            );
          case 'cutpath':
            return (
              <div className="ps-docker-section">
                <div className="ps-docker-header">Cut Path</div>
                <div className="ps-docker-body"><TruePathPanel /></div>
              </div>
            );
          case 'arc':
            return (
              <div className="ps-docker-section">
                <div className="ps-docker-header">Arc Interpolation</div>
                <div className="ps-docker-body"><ArcInterpolationPanel /></div>
              </div>
            );
          case 'inkcost':
            return (
              <div className="ps-docker-section">
                <div className="ps-docker-header">Ink Cost</div>
                <div className="ps-docker-body"><InkCostAnalyticsPanel /></div>
              </div>
            );
          case 'daemon':
            return (
              <div className="ps-docker-section">
                <div className="ps-docker-header">Daemon</div>
                <div className="ps-docker-body"><DaemonMonitorPanel /></div>
              </div>
            );
          default:
            return null;
        }
      }}
    />
  );

  return (
    <WorkspaceShell
      title="PRINTSYNC"
      toolbarContent={
        <>
          <span className="ps-toolbar-label">RIP</span>
          <div className="ps-toolbar-sep" />
          <button className="ps-tool-btn primary" type="button" onClick={handleIngest} disabled={ingesting}><PlusIcon /> {ingesting ? 'LOADING...' : 'INGEST'}</button>
          <div className="ps-toolbar-spacer" />
          <span className="ps-toolbar-label">{activeCount}/{devices.length} active</span>
        </>
      }
      navContent={<LeftSidebar onBack={onBack} />}
      hideToolbarBack
      rightDocker={rightDocker}
      rightDockerCollapsed={rightDockerCollapsed}
      propertiesBarContent={<PropertiesStrip artwork={artwork} />}
      workspaceBarContent={<WorkspaceStrip />}
      statusBarContent={<StatusBarContent workspace="rip" engineStatus={engineStatus} activeJob={activeJob} />}
      onBack={onBack}
    >
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        {calibrationActive ? <CalibrationTool /> : (
          <ProductionCanvas artwork={artwork} onProgress={handleProgressUpdate} />
        )}

        <ProgressBar
          isVisible={isProgressVisible}
          progress={tileProgress.loaded}
          total={tileProgress.total}
          statusText={statusTextMap[ingestState]}
          speedText={speedText}
          etaText={etaText}
        />
      </div>
    </WorkspaceShell>
  );
}
