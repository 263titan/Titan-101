// ─────────────────────────────────────────────────────────────────────────────
// Titan Update Server — Express REST API
// Release channel management, delta patch hosting, staged rollouts, rollback.
// ─────────────────────────────────────────────────────────────────────────────
import express from 'express';
import cors from 'cors';
import crypto from 'crypto';
import type { Server } from 'node:http';
import { createLogger, TITAN_VERSION, UPDATE_CHANNELS } from '@titan/common';
import type { UpdateChannel } from '@titan/common';

const log = createLogger('updater');
const app: import('express').Express = express();
const PORT = parseInt(process.env['UPDATE_PORT'] ?? '50080', 10);

app.use(cors());
app.use(express.json());

// ── In-memory data store (production: S3/DB) ────────────────────────────────

interface ReleaseArtifact {
  id: string;
  version: string;
  channel: UpdateChannel;
  filename: string;
  sizeBytes: number;
  sha256: string;
  signature: string;
  platform: string;
  arch: string;
  createdAt: string;
  releaseNotes: string;
}

interface Release {
  id: string;
  version: string;
  channel: UpdateChannel;
  artifacts: ReleaseArtifact[];
  releaseNotes: string;
  createdAt: string;
  publishedAt: string | null;
  isRollback: boolean;
  replacesVersion: string | null;
}

interface RolloutStage {
  id: string;
  releaseId: string;
  channel: UpdateChannel;
  percentTarget: number;
  currentPercent: number;
  status: 'pending' | 'active' | 'completed' | 'paused' | 'rolled-back';
  startedAt: string | null;
  completedAt: string | null;
  errorRate: number;
  totalDownloads: number;
  totalInstalls: number;
  totalErrors: number;
}

interface DeltaPatch {
  id: string;
  fromVersion: string;
  toVersion: string;
  platform: string;
  arch: string;
  patchSizeBytes: number;
  sha256: string;
  signature: string;
  createdAt: string;
}

// Seed with demo data
const releases: Release[] = [
  {
    id: 'rel-001',
    version: '0.1.1',
    channel: 'stable',
    artifacts: [
      { id: 'art-001', version: '0.1.1', channel: 'stable', filename: 'titan-0.1.1-win32-x64.exe', sizeBytes: 185_000_000, sha256: crypto.randomBytes(32).toString('hex'), signature: crypto.randomBytes(256).toString('hex'), platform: 'win32', arch: 'x64', createdAt: '2025-07-14T00:00:00Z', releaseNotes: '' },
      { id: 'art-002', version: '0.1.1', channel: 'stable', filename: 'titan-0.1.1-darwin-arm64.dmg', sizeBytes: 192_000_000, sha256: crypto.randomBytes(32).toString('hex'), signature: crypto.randomBytes(256).toString('hex'), platform: 'darwin', arch: 'arm64', createdAt: '2025-07-14T00:00:00Z', releaseNotes: '' },
    ],
    releaseNotes: 'Initial stable release with PlotSync, PrintSync, and core engines.',
    createdAt: '2025-07-14T00:00:00Z',
    publishedAt: '2025-07-14T00:00:00Z',
    isRollback: false,
    replacesVersion: null,
  },
  {
    id: 'rel-002',
    version: '0.2.0-beta.1',
    channel: 'beta',
    artifacts: [
      { id: 'art-003', version: '0.2.0-beta.1', channel: 'beta', filename: 'titan-0.2.0-beta.1-win32-x64.exe', sizeBytes: 195_000_000, sha256: crypto.randomBytes(32).toString('hex'), signature: crypto.randomBytes(256).toString('hex'), platform: 'win32', arch: 'x64', createdAt: '2025-07-14T12:00:00Z', releaseNotes: '' },
    ],
    releaseNotes: 'Beta: Added FontSync, Production Manager, and installer.',
    createdAt: '2025-07-14T12:00:00Z',
    publishedAt: '2025-07-14T12:00:00Z',
    isRollback: false,
    replacesVersion: '0.1.1',
  },
  {
    id: 'rel-003',
    version: '0.2.0-canary.1',
    channel: 'canary',
    artifacts: [
      { id: 'art-004', version: '0.2.0-canary.1', channel: 'canary', filename: 'titan-0.2.0-canary.1-win32-x64.exe', sizeBytes: 200_000_000, sha256: crypto.randomBytes(32).toString('hex'), signature: crypto.randomBytes(256).toString('hex'), platform: 'win32', arch: 'x64', createdAt: '2025-07-14T18:00:00Z', releaseNotes: '' },
    ],
    releaseNotes: 'Canary: N-API bindings, ERP integration, auto-updater.',
    createdAt: '2025-07-14T18:00:00Z',
    publishedAt: null,
    isRollback: false,
    replacesVersion: null,
  },
];

const rollouts: RolloutStage[] = [
  {
    id: 'roll-001', releaseId: 'rel-001', channel: 'stable',
    percentTarget: 100, currentPercent: 100, status: 'completed',
    startedAt: '2025-07-14T00:00:00Z', completedAt: '2025-07-14T00:05:00Z',
    errorRate: 0.001, totalDownloads: 1500, totalInstalls: 1498, totalErrors: 2,
  },
];

const deltaPatches: DeltaPatch[] = [
  {
    id: 'delta-001', fromVersion: '0.1.0', toVersion: '0.1.1',
    platform: 'win32', arch: 'x64', patchSizeBytes: 12_500_000,
    sha256: crypto.randomBytes(32).toString('hex'),
    signature: crypto.randomBytes(256).toString('hex'),
    createdAt: '2025-07-14T00:00:00Z',
  },
];

// ── Helpers ──────────────────────────────────────────────────────────────────
function generateId(): string {
  return `${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;
}

function signArtifact(data: Buffer): string {
  // In production, use RSA/ECDSA private key from cert-authority
  return crypto.createHash('sha256').update(data).update('titan-signing-key').digest('hex');
}

// ── Routes ───────────────────────────────────────────────────────────────────

// Health
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'titan-updater', timestamp: new Date().toISOString() });
});

// ── Release Management ───────────────────────────────────────────────────────

// List releases
app.get('/api/v1/releases', (req, res) => {
  const { channel, platform, arch, limit = '20' } = req.query;
  let filtered = releases;

  if (channel) filtered = filtered.filter(r => r.channel === channel);
  if (platform) filtered = filtered.filter(r => r.artifacts.some(a => a.platform === platform));
  if (arch) filtered = filtered.filter(r => r.artifacts.some(a => a.arch === arch));

  const limitNum = parseInt(limit as string, 10);
  const paginated = filtered.slice(0, limitNum);

  res.json({
    releases: paginated.map(r => ({
      id: r.id, version: r.version, channel: r.channel,
      releaseNotes: r.releaseNotes, createdAt: r.createdAt,
      publishedAt: r.publishedAt, isRollback: r.isRollback,
      replacesVersion: r.replacesVersion,
      artifactCount: r.artifacts.length,
    })),
    total: filtered.length,
  });
});

// Get release by ID
app.get('/api/v1/releases/:id', (req, res) => {
  const release = releases.find(r => r.id === req.params['id']);
  if (!release) { res.status(404).json({ error: 'Release not found' }); return; }
  res.json(release);
});

// Create release
app.post('/api/v1/releases', (req, res) => {
  const { version, channel, releaseNotes, artifacts } = req.body;
  if (!version || !channel) {
    res.status(400).json({ error: 'version and channel are required' });
    return;
  }

  const release: Release = {
    id: generateId(),
    version,
    channel,
    artifacts: (artifacts ?? []).map((a: Record<string, unknown>) => ({
      id: generateId(),
      version,
      channel,
      filename: a['filename'] ?? `${version}-${a['platform']}-${a['arch']}.exe`,
      sizeBytes: a['sizeBytes'] ?? 0,
      sha256: a['sha256'] ?? crypto.randomBytes(32).toString('hex'),
      signature: signArtifact(Buffer.from(version + (a['filename'] ?? ''))),
      platform: a['platform'] ?? 'win32',
      arch: a['arch'] ?? 'x64',
      createdAt: new Date().toISOString(),
      releaseNotes: '',
    })),
    releaseNotes: releaseNotes ?? '',
    createdAt: new Date().toISOString(),
    publishedAt: null,
    isRollback: false,
    replacesVersion: null,
  };

  releases.push(release);
  log.info('Release created', { id: release.id, version, channel });
  res.status(201).json(release);
});

// Publish release (make it live)
app.post('/api/v1/releases/:id/publish', (req, res) => {
  const release = releases.find(r => r.id === req.params['id']);
  if (!release) { res.status(404).json({ error: 'Release not found' }); return; }
  if (release.publishedAt) {
    res.status(400).json({ error: 'Release already published' }); return;
  }

  release.publishedAt = new Date().toISOString();
  log.info('Release published', { id: release.id, version: release.version, channel: release.channel });
  res.json({ publishedAt: release.publishedAt });
});

// Delete release
app.delete('/api/v1/releases/:id', (req, res) => {
  const idx = releases.findIndex(r => r.id === req.params['id']);
  if (idx === -1) { res.status(404).json({ error: 'Release not found' }); return; }
  releases.splice(idx, 1);
  res.json({ deleted: true });
});

// ── Update Check (client-facing) ─────────────────────────────────────────────

// Check for updates
app.get('/api/v1/update/check', (req, res) => {
  const { currentVersion, channel = 'stable', platform = 'win32', arch = 'x64' } = req.query;

  const channelReleases = releases
    .filter(r => r.channel === channel && r.publishedAt)
    .sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));

  const latest = channelReleases[0];
  if (!latest) {
    res.json({ updateAvailable: false, currentVersion, latestVersion: currentVersion });
    return;
  }

  // Check if the requested version is older
  const isOutdated = currentVersion && latest.version.localeCompare(currentVersion as string, undefined, { numeric: true }) > 0;
  if (!isOutdated) {
    res.json({ updateAvailable: false, currentVersion, latestVersion: latest.version });
    return;
  }

  const artifact = latest.artifacts.find(a => a.platform === platform && a.arch === arch);
  const delta = deltaPatches.find(d =>
    d.fromVersion === currentVersion && d.toVersion === latest.version &&
    d.platform === platform && d.arch === arch,
  );

  res.json({
    updateAvailable: true,
    currentVersion,
    latestVersion: latest.version,
    channel: latest.channel,
    releaseNotes: latest.releaseNotes,
    artifact: artifact ? {
      id: artifact.id,
      filename: artifact.filename,
      sizeBytes: artifact.sizeBytes,
      sha256: artifact.sha256,
      signature: artifact.signature,
      downloadUrl: `/api/v1/artifacts/${artifact.id}/download`,
    } : null,
    delta: delta ? {
      id: delta.id,
      patchSizeBytes: delta.patchSizeBytes,
      sha256: delta.sha256,
      signature: delta.signature,
      downloadUrl: `/api/v1/deltas/${delta.id}/download`,
    } : null,
  });
});

// ── Artifacts ────────────────────────────────────────────────────────────────

// Download artifact
app.get('/api/v1/artifacts/:id/download', (req, res) => {
  let artifact: ReleaseArtifact | undefined;
  for (const release of releases) {
    artifact = release.artifacts.find(a => a.id === req.params['id']);
    if (artifact) break;
  }

  if (!artifact) { res.status(404).json({ error: 'Artifact not found' }); return; }

  // In production: stream from S3
  // For now, return metadata
  res.json({
    artifact: artifact.filename,
    sizeBytes: artifact.sizeBytes,
    sha256: artifact.sha256,
    signature: artifact.signature,
    message: 'In production, this would stream the binary from S3/CDN',
  });
});

// Get artifact info
app.get('/api/v1/artifacts/:id', (req, res) => {
  let artifact: ReleaseArtifact | undefined;
  for (const release of releases) {
    artifact = release.artifacts.find(a => a.id === req.params['id']);
    if (artifact) break;
  }

  if (!artifact) { res.status(404).json({ error: 'Artifact not found' }); return; }
  res.json(artifact);
});

// ── Delta Patches ────────────────────────────────────────────────────────────

// List delta patches
app.get('/api/v1/deltas', (req, res) => {
  const { fromVersion, toVersion, platform, arch } = req.query;
  let filtered = deltaPatches;

  if (fromVersion) filtered = filtered.filter(d => d.fromVersion === fromVersion);
  if (toVersion) filtered = filtered.filter(d => d.toVersion === toVersion);
  if (platform) filtered = filtered.filter(d => d.platform === platform);
  if (arch) filtered = filtered.filter(d => d.arch === arch);

  res.json({ deltas: filtered, total: filtered.length });
});

// Generate delta patch
app.post('/api/v1/deltas', (req, res) => {
  const { fromVersion, toVersion, platform = 'win32', arch = 'x64' } = req.body;
  if (!fromVersion || !toVersion) {
    res.status(400).json({ error: 'fromVersion and toVersion are required' }); return;
  }

  // Check if patch already exists
  const existing = deltaPatches.find(d =>
    d.fromVersion === fromVersion && d.toVersion === toVersion &&
    d.platform === platform && d.arch === arch,
  );
  if (existing) { res.json(existing); return; }

  const patch: DeltaPatch = {
    id: generateId(),
    fromVersion,
    toVersion,
    platform,
    arch,
    patchSizeBytes: Math.floor(Math.random() * 20_000_000) + 5_000_000,
    sha256: crypto.randomBytes(32).toString('hex'),
    signature: signArtifact(Buffer.from(`${fromVersion}->${toVersion}`)),
    createdAt: new Date().toISOString(),
  };

  deltaPatches.push(patch);
  log.info('Delta patch created', { id: patch.id, fromVersion, toVersion });
  res.status(201).json(patch);
});

// Download delta patch
app.get('/api/v1/deltas/:id/download', (req, res) => {
  const patch = deltaPatches.find(d => d.id === req.params['id']);
  if (!patch) { res.status(404).json({ error: 'Delta patch not found' }); return; }

  // In production: stream bsdiff patch from S3
  res.json({
    delta: patch.id,
    patchSizeBytes: patch.patchSizeBytes,
    sha256: patch.sha256,
    signature: patch.signature,
    message: 'In production, this would stream the bsdiff patch from S3/CDN',
  });
});

// ── Rollout Management ───────────────────────────────────────────────────────

// List rollouts
app.get('/api/v1/rollouts', (req, res) => {
  const { channel, status } = req.query;
  let filtered = rollouts;

  if (channel) filtered = filtered.filter(r => r.channel === channel);
  if (status) filtered = filtered.filter(r => r.status === status);

  res.json({ rollouts: filtered, total: filtered.length });
});

// Create rollout
app.post('/api/v1/rollouts', (req, res) => {
  const { releaseId, channel, percentTarget = 100 } = req.body;
  if (!releaseId || !channel) {
    res.status(400).json({ error: 'releaseId and channel are required' }); return;
  }

  const release = releases.find(r => r.id === releaseId);
  if (!release) { res.status(404).json({ error: 'Release not found' }); return; }

  const rollout: RolloutStage = {
    id: generateId(),
    releaseId,
    channel,
    percentTarget: Math.min(100, Math.max(1, percentTarget)),
    currentPercent: 0,
    status: 'pending',
    startedAt: null,
    completedAt: null,
    errorRate: 0,
    totalDownloads: 0,
    totalInstalls: 0,
    totalErrors: 0,
  };

  rollouts.push(rollout);
  log.info('Rollout created', { id: rollout.id, releaseId, channel, target: rollout.percentTarget });
  res.status(201).json(rollout);
});

// Update rollout (advance, pause, rollback)
app.patch('/api/v1/rollouts/:id', (req, res) => {
  const rollout = rollouts.find(r => r.id === req.params['id']);
  if (!rollout) { res.status(404).json({ error: 'Rollout not found' }); return; }

  const { status, percentTarget, errorRate } = req.body;

  if (status) rollout.status = status;
  if (percentTarget !== undefined) rollout.percentTarget = Math.min(100, Math.max(1, percentTarget));
  if (errorRate !== undefined) rollout.errorRate = errorRate;

  if (status === 'active' && !rollout.startedAt) {
    rollout.startedAt = new Date().toISOString();
  }
  if (status === 'completed') {
    rollout.completedAt = new Date().toISOString();
    rollout.currentPercent = rollout.percentTarget;
  }
  if (status === 'paused' || status === 'rolled-back') {
    rollout.completedAt = new Date().toISOString();
  }

  // Auto-rollback if error rate > 5%
  if (rollout.errorRate > 5 && rollout.status === 'active') {
    rollout.status = 'rolled-back';
    rollout.completedAt = new Date().toISOString();
    log.warn('Auto-rollback triggered', { rolloutId: rollout.id, errorRate: rollout.errorRate });
  }

  res.json(rollout);
});

// ── Channel Management ───────────────────────────────────────────────────────

// Get channel info
app.get('/api/v1/channels', (_req, res) => {
  const channelInfo = UPDATE_CHANNELS.map(ch => {
    const channelReleases = releases.filter(r => r.channel === ch);
    const latest = channelReleases.find(r => r.publishedAt);
    const activeRollout = rollouts.find(r => r.channel === ch && r.status === 'active');
    return {
      channel: ch,
      latestVersion: latest?.version ?? null,
      releaseCount: channelReleases.length,
      hasActiveRollout: !!activeRollout,
      rolloutId: activeRollout?.id ?? null,
    };
  });

  res.json({ channels: channelInfo });
});

// ── Rollback ─────────────────────────────────────────────────────────────────

// Create rollback release
app.post('/api/v1/rollbacks', (req, res) => {
  const { channel, toVersion } = req.body;
  if (!channel || !toVersion) {
    res.status(400).json({ error: 'channel and toVersion are required' }); return;
  }

  const targetRelease = releases.find(r => r.channel === channel && r.version === toVersion);
  if (!targetRelease) {
    res.status(404).json({ error: `Release ${toVersion} not found in channel ${channel}` }); return;
  }

  // Create a rollback release that redirects clients to the target version
  const rollback: Release = {
    id: generateId(),
    version: targetRelease.version,
    channel,
    artifacts: targetRelease.artifacts.map(a => ({
      ...a,
      id: generateId(),
      createdAt: new Date().toISOString(),
    })),
    releaseNotes: `ROLLBACK: Reverting to ${toVersion}`,
    createdAt: new Date().toISOString(),
    publishedAt: new Date().toISOString(),
    isRollback: true,
    replacesVersion: releases.find(r => r.channel === channel && r.publishedAt)?.version ?? null,
  };

  releases.push(rollback);
  log.info('Rollback published', { id: rollback.id, channel, toVersion });
  res.status(201).json(rollback);
});

// ── Telemetry ────────────────────────────────────────────────────────────────

// Report install result
app.post('/api/v1/telemetry/install', (req, res) => {
  const { rolloutId, success, error, platform, arch, version } = req.body;

  if (rolloutId) {
    const rollout = rollouts.find(r => r.id === rolloutId);
    if (rollout) {
      rollout.totalDownloads++;
      if (success) {
        rollout.totalInstalls++;
      } else {
        rollout.totalErrors++;
        rollout.errorRate = rollout.totalErrors / rollout.totalDownloads;
      }
    }
  }

  log.info('Install telemetry', { rolloutId, success, error, platform, arch, version });
  res.json({ received: true });
});

// ── Stats ────────────────────────────────────────────────────────────────────

app.get('/api/v1/stats', (_req, res) => {
  const totalReleases = releases.length;
  const publishedReleases = releases.filter(r => r.publishedAt).length;
  const totalArtifacts = releases.reduce((sum, r) => sum + r.artifacts.length, 0);
  const totalDeltas = deltaPatches.length;
  const activeRollouts = rollouts.filter(r => r.status === 'active').length;

  res.json({
    totalReleases,
    publishedReleases,
    totalArtifacts,
    totalDeltas,
    activeRollouts,
    channels: UPDATE_CHANNELS,
    serverVersion: TITAN_VERSION,
  });
});

// ── Export for testing ────────────────────────────────────────────────────────
export { app };

// ── Start ────────────────────────────────────────────────────────────────────
export function startServer(port = PORT): Server {
  const server = app.listen(port, () => {
    log.info('Update Server listening', { port });
  });

  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    log.info('Shutting down Update Server');
    server.close((error) => {
      if (error) {
        log.error('Update Server shutdown failed', error);
        process.exitCode = 1;
        return;
      }
      log.info('Update Server stopped');
    });
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  return server;
}
