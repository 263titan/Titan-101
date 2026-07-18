import * as http from 'http';
import * as fs from 'fs/promises';
import * as path from 'path';
import { createLogger } from '@titan/common';

const log = createLogger('fontsrv:server');

const MIME_TYPES: Record<string, string> = {
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

export class FontServer {
  private server: http.Server | null = null;
  private fonts = new Map<string, string>();

  start(port: number): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        const url = req.url;
        if (!url) {
          res.writeHead(400);
          res.end();
          return;
        }

        const fontId = decodeURIComponent(url.slice(1));
        const filePath = this.fonts.get(fontId);

        if (!filePath) {
          res.writeHead(404);
          res.end(JSON.stringify({ error: 'Font not found' }));
          return;
        }

        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';

        fs.readFile(filePath)
          .then((data) => {
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(data);
          })
          .catch(() => {
            res.writeHead(500);
            res.end(JSON.stringify({ error: 'Failed to read font file' }));
          });
      });

      this.server.on('error', (err) => {
        log.error('Font server error', err instanceof Error ? err : new Error(String(err)));
        reject(err);
      });

      this.server.listen(port, '0.0.0.0', () => {
        log.info('Font server listening', { port });
        resolve();
      });
    });
  }

  stop(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.server) {
        resolve();
        return;
      }
      this.server.close(() => {
        this.server = null;
        resolve();
      });
    });
  }

  addFont(fontId: string, filePath: string): void {
    this.fonts.set(fontId, filePath);
  }

  removeFont(fontId: string): boolean {
    return this.fonts.delete(fontId);
  }
}
