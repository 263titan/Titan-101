// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

const mockRun = jest.fn().mockReturnValue({ changes: 0 });
const mockAll = jest.fn().mockReturnValue([]);
const mockExec = jest.fn();
const mockPragma = jest.fn();
const mockClose = jest.fn();
const mockPrepare = jest.fn().mockReturnValue({ run: mockRun, all: mockAll });
const mockTransaction = jest.fn().mockImplementation((fn: (...args: unknown[]) => unknown) => {
  return (...args: unknown[]) => fn(...args);
});

jest.mock('better-sqlite3', () => {
  return jest.fn().mockImplementation(() => ({
    prepare: mockPrepare,
    exec: mockExec,
    pragma: mockPragma,
    close: mockClose,
    transaction: mockTransaction,
  }));
});

import { LogStore } from './log-store';

describe('LogStore', () => {
  let store: LogStore;

  beforeAll(() => {
    store = new LogStore('/tmp/synctrace-test');
  });

  afterAll(() => {
    store.close();
  });

  describe('constructor', () => {
    it('creates the database and applies schema', () => {
      expect(mockExec).toHaveBeenCalled();
      expect(mockPragma).toHaveBeenCalledWith('journal_mode = WAL');
      expect(mockPragma).toHaveBeenCalledWith('synchronous = NORMAL');
    });
  });

  describe('insert', () => {
    it('prepares and runs an INSERT statement', () => {
      store.insert({
        level: 'info',
        message: 'Test log',
        service: 'test-svc',
        timestamp: '2025-01-01T00:00:00Z',
        context: '{}',
        error: '',
      });
      expect(mockPrepare).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO log_entries'),
      );
      expect(mockRun).toHaveBeenCalled();
    });
  });

  describe('insertBatch', () => {
    it('wraps inserts in a transaction', () => {
      const entries = Array.from({ length: 3 }, (_, i) => ({
        level: 'warn',
        message: `Batch ${i}`,
        service: 'batch',
        timestamp: '2025-01-01T00:00:00Z',
        context: '{}',
        error: '',
      }));
      store.insertBatch(entries);
      expect(mockTransaction).toHaveBeenCalled();
    });
  });

  describe('query', () => {
    it('returns results from database', () => {
      mockAll.mockReturnValueOnce([
        { id: '1', level: 'info', message: 'Hello', service: 's', timestamp: '2025-01-01T00:00:00Z', context: '{}', error: '' },
      ]);
      const results = store.query({ service: 's' });
      expect(results).toHaveLength(1);
      expect(results[0]!.message).toBe('Hello');
    });

    it('builds WHERE clause with level filter', () => {
      store.query({ service: 's', level: 'error' });
      expect(mockPrepare).toHaveBeenCalledWith(
        expect.stringContaining('level = ?'),
      );
    });

    it('builds WHERE clause with search (LIKE)', () => {
      store.query({ service: 's', search: 'foo' });
      expect(mockPrepare).toHaveBeenCalledWith(
        expect.stringContaining('message LIKE ?'),
      );
    });

    it('builds WHERE clause with since filter', () => {
      store.query({ service: 's', since: '2025-01-01T00:00:00Z' });
      expect(mockPrepare).toHaveBeenCalledWith(
        expect.stringContaining('timestamp >= ?'),
      );
    });
  });

  describe('countByLevel', () => {
    it('returns level counts from database', () => {
      mockAll.mockReturnValueOnce([
        { level: 'info', cnt: 5 },
        { level: 'error', cnt: 2 },
      ]);
      const counts = store.countByLevel();
      expect(counts).toEqual({ info: 5, error: 2 });
    });
  });

  describe('recordMetric', () => {
    it('prepares and runs a metrics INSERT', () => {
      store.recordMetric('cpu', 75.5, { host: 'srv-1' });
      expect(mockPrepare).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO metrics'),
      );
      expect(mockRun).toHaveBeenCalled();
    });
  });

  describe('runRetention', () => {
    it('returns deleted count from DELETE', () => {
      mockRun.mockReturnValueOnce({ changes: 3 });
      const result = store.runRetention(30);
      expect(result.deleted).toBe(3);
    });

    it('returns 0 when nothing deleted', () => {
      mockRun.mockReturnValue({ changes: 0 });
      const result = store.runRetention(90);
      expect(result.deleted).toBe(0);
    });
  });

  describe('close', () => {
    it('closes the database', () => {
      store.close();
      expect(mockClose).toHaveBeenCalled();
    });
  });
});
