// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.
import { FontScanner } from './font-scanner';

describe('FontScanner', () => {
  let scanner: FontScanner;

  beforeEach(() => {
    scanner = new FontScanner();
  });

  describe('listAll and getCount', () => {
    it('returns empty list for fresh scanner', () => {
      expect(scanner.listAll()).toHaveLength(0);
      expect(scanner.getCount()).toBe(0);
    });
  });

  describe('scanDirectory', () => {
    it('returns empty array for non-existent directory', async () => {
      const results = await scanner.scanDirectory('/nonexistent/path/12345');
      expect(results).toHaveLength(0);
    });

    it('returns empty array for empty directory', async () => {
      const fs = require('fs');
      const os = require('os');
      const path = require('path');
      const tmpDir = path.join(os.tmpdir(), `fontsrv-test-${Date.now()}`);
      fs.mkdirSync(tmpDir, { recursive: true });
      const results = await scanner.scanDirectory(tmpDir);
      expect(results).toHaveLength(0);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });
  });

  describe('getFontInfo', () => {
    it('returns null for unknown file path', async () => {
      const result = await scanner.getFontInfo('/unknown/font.ttf');
      expect(result).toBeNull();
    });

    it('returns null for non-font extension', async () => {
      const result = await scanner.getFontInfo('/some/file.txt');
      expect(result).toBeNull();
    });
  });

  describe('findDuplicates', () => {
    it('returns empty array when no duplicates exist', () => {
      const dupes = scanner.findDuplicates();
      expect(dupes).toHaveLength(0);
    });
  });
});
