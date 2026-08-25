import React, { useEffect, useState } from 'react';
import { DockerPanel } from '@titan/ui';

interface JobStatus {
  queueLength: number;
  currentJob: any;
}

export function HardwareQueueDocker() {
  const [status, setStatus] = useState<JobStatus | null>(null);

  useEffect(() => {
    let mounted = true;
    const poll = async () => {
      try {
        const res = await window.titanPlotsync?.hardware.getQueueStatus();
        if (mounted && res?.success && res.status) {
          setStatus(res.status);
        }
      } catch (err) {
        // ignore
      }
      if (mounted) setTimeout(poll, 2000);
    };
    poll();
    return () => { mounted = false; };
  }, []);

  const handleCancel = async (jobId: string) => {
    await window.titanPlotsync?.hardware.cancelJob(jobId);
    // Let the poller update the UI naturally
  };

  return (
    <div className="ps-hardware-queue-docker" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <DockerPanel title="Spooler Queue">
        <div style={{ marginBottom: '12px', padding: '0 12px' }}>
          <strong>Queue Length:</strong> {status?.queueLength ?? 0}
        </div>
        {status?.currentJob ? (
          <div style={{ background: 'rgba(255,255,255,0.05)', padding: '12px', margin: '0 12px 12px 12px', borderRadius: '4px' }}>
            <div style={{ fontSize: '12px', color: '#888', marginBottom: '4px' }}>ACTIVE JOB</div>
            <div style={{ fontSize: '14px', fontFamily: 'monospace', marginBottom: '4px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {status.currentJob.id}
            </div>
            <div style={{ fontSize: '12px', marginBottom: '12px' }}>
              Format: <span style={{ textTransform: 'uppercase' }}>{status.currentJob.format}</span>
            </div>
            <button 
              type="button" 
              style={{ width: '100%', padding: '6px', background: 'rgba(239,68,68,0.1)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '4px', cursor: 'pointer', transition: 'background 0.2s' }}
              onMouseOver={(e) => e.currentTarget.style.background = 'rgba(239,68,68,0.2)'}
              onMouseOut={(e) => e.currentTarget.style.background = 'rgba(239,68,68,0.1)'}
              onClick={() => handleCancel(status.currentJob.id)}
            >
              Cancel Job
            </button>
          </div>
        ) : (
          <div style={{ color: 'rgba(255,255,255,0.4)', fontStyle: 'italic', fontSize: '12px', textAlign: 'center', padding: '16px 0' }}>
            No active jobs.
          </div>
        )}
      </DockerPanel>
    </div>
  );
}
