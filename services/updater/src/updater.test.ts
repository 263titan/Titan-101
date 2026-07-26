import { app } from './index';
import type { Server } from 'node:http';

interface ApiResponse {
  status: number;
  // Express returns several distinct JSON payload shapes in this API.
  body: unknown;
}

let server: Server;
let baseUrl: string;

async function request(path: string, init?: RequestInit): Promise<ApiResponse> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...init?.headers,
    },
  });
  return { status: response.status, body: await response.json() };
}

const api = {
  get: (path: string) => request(path),
  post: (path: string) => ({
    send: (body: unknown) => request(path, { method: 'POST', body: JSON.stringify(body) }),
  }),
};

describe('updater REST API', () => {
  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Updater test server did not expose a TCP address');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  });
  describe('GET /health', () => {
    it('returns 200 with status ok', async () => {
      const res = await api.get('/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.service).toBe('titan-updater');
    });
  });

  describe('GET /api/v1/releases', () => {
    it('returns a list of releases', async () => {
      const res = await api.get('/api/v1/releases');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.releases)).toBe(true);
      expect(res.body.releases.length).toBeGreaterThanOrEqual(1);
    });

    it('supports channel filter', async () => {
      const res = await api.get('/api/v1/releases?channel=stable');
      expect(res.status).toBe(200);
      expect(res.body.releases.every((r: { channel: string }) => r.channel === 'stable')).toBe(true);
    });

    it('supports limit parameter', async () => {
      const res = await api.get('/api/v1/releases?limit=1');
      expect(res.status).toBe(200);
      expect(res.body.releases.length).toBeLessThanOrEqual(1);
    });
  });

  describe('GET /api/v1/releases/:id', () => {
    it('returns release by ID', async () => {
      const res = await api.get('/api/v1/releases/rel-001');
      expect(res.status).toBe(200);
      expect(res.body.id).toBe('rel-001');
      expect(res.body.version).toBe('0.1.1');
    });

    it('returns 404 for unknown ID', async () => {
      const res = await api.get('/api/v1/releases/rel-unknown');
      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Release not found');
    });
  });

  describe('POST /api/v1/releases', () => {
    it('creates a new release', async () => {
      const res = await api.post('/api/v1/releases').send({
        version: '0.3.0',
        channel: 'beta',
        releaseNotes: 'Test release',
      });
      expect(res.status).toBe(201);
      expect(res.body.version).toBe('0.3.0');
      expect(res.body.channel).toBe('beta');
      expect(res.body.id).toBeDefined();
    });

    it('returns 400 without required fields', async () => {
      const res = await api.post('/api/v1/releases').send({});
      expect(res.status).toBe(400);
    });
  });

  describe('POST /api/v1/releases/:id/publish', () => {
    it('publishes an unpublished release', async () => {
      const createRes = await api.post('/api/v1/releases').send({
        version: '0.4.0',
        channel: 'canary',
        releaseNotes: 'To publish',
      });
      const publishRes = await api.post(`/api/v1/releases/${createRes.body.id}/publish`).send({});
      expect(publishRes.status).toBe(200);
      expect(publishRes.body.publishedAt).toBeDefined();
    });

    it('returns 404 for unknown release', async () => {
      const res = await api.post('/api/v1/releases/rel-fake/publish').send({});
      expect(res.status).toBe(404);
    });
  });

  describe('GET /api/v1/update/check', () => {
    it('returns update check result', async () => {
      const res = await api.get('/api/v1/update/check?currentVersion=0.1.0&channel=stable');
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('updateAvailable');
    });
  });

  describe('GET /api/v1/channels', () => {
    it('returns channel info', async () => {
      const res = await api.get('/api/v1/channels');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.channels)).toBe(true);
      expect(res.body.channels.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('POST /api/v1/deltas', () => {
    it('creates a delta patch', async () => {
      const res = await api.post('/api/v1/deltas').send({
        fromVersion: '0.3.0',
        toVersion: '0.4.0',
        platform: 'win32',
        arch: 'x64',
      });
      expect(res.status).toBe(201);
      expect(res.body.fromVersion).toBe('0.3.0');
      expect(res.body.toVersion).toBe('0.4.0');
      expect(res.body.sha256).toBeDefined();
    });

    it('returns 400 without required fields', async () => {
      const res = await api.post('/api/v1/deltas').send({});
      expect(res.status).toBe(400);
    });

    it('returns existing patch if already created', async () => {
      const res1 = await api.post('/api/v1/deltas').send({
        fromVersion: '0.5.0',
        toVersion: '0.6.0',
        platform: 'win32',
        arch: 'x64',
      });
      const res2 = await api.post('/api/v1/deltas').send({
        fromVersion: '0.5.0',
        toVersion: '0.6.0',
        platform: 'win32',
        arch: 'x64',
      });
      expect(res1.body.id).toBe(res2.body.id);
    });
  });

  describe('GET /api/v1/rollouts', () => {
    it('returns rollouts list', async () => {
      const res = await api.get('/api/v1/rollouts');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.rollouts)).toBe(true);
      expect(res.body.rollouts.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('GET /api/v1/stats', () => {
    it('returns stats', async () => {
      const res = await api.get('/api/v1/stats');
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('totalReleases');
      expect(res.body).toHaveProperty('serverVersion');
    });
  });
});
