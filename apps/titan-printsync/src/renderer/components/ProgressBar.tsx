import { useEffect, useState } from 'react';

interface Props {
  isVisible: boolean;
  progress: number;
  total: number;
  statusText: string;
  speedText?: string;
  etaText?: string;
}

export function ProgressBar({ isVisible, progress, total, statusText, speedText, etaText }: Props) {
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    if (isVisible) {
      setHidden(false);
      return undefined;
    } else {
      const t = setTimeout(() => setHidden(true), 350);
      return () => clearTimeout(t);
    }
  }, [isVisible]);

  if (hidden) return null;

  const isIndeterminate = !total || total === 0;
  const percentage = isIndeterminate ? 0 : Math.min(100, Math.round((progress / total) * 100));

  return (
    <div className="ps-progress-bar-container" style={{ opacity: isVisible ? 1 : 0, transition: 'opacity 0.25s' }}>
      <div className="ps-progress-bar-card">
        <div className="ps-progress-bar-header">
          <span className="ps-progress-bar-title">
            {isIndeterminate ? 'Preparing artwork…' : 'Loading Artwork'}
          </span>
          <span className="ps-progress-bar-eta">
            {isIndeterminate ? '' : (etaText || '')}
          </span>
        </div>

        <div className="ps-progress-bar-track">
          <div
            className={`ps-progress-bar-fill ${isIndeterminate ? 'ps-progress-bar-fill--indeterminate' : ''}`}
            style={{ width: isIndeterminate ? '100%' : `${percentage}%` }}
          />
        </div>

        <div className="ps-progress-bar-footer">
          <span className="ps-progress-bar-percent">
            {isIndeterminate ? statusText || 'Reading file…' : `${percentage}%`}
          </span>
          <span className="ps-progress-bar-speed">
            {!isIndeterminate && speedText ? speedText : ''}
          </span>
          <span className="ps-progress-bar-count">
            {isIndeterminate ? '' : `${progress.toLocaleString()} / ${total.toLocaleString()}`}
          </span>
        </div>
      </div>
    </div>
  );
}
