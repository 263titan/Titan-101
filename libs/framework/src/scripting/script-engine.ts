// ─────────────────────────────────────────────────────────────────────────────
// TitanFramework — Script Engine
// TypeScript/JavaScript scripting capabilities for automation, custom drivers,
// and e-commerce storefront integrations.
// ─────────────────────────────────────────────────────────────────────────────
import { EventEmitter } from 'events';
import { createContext, type Context, type Script } from 'vm';
import { randomUUID } from 'crypto';
import { createLogger } from '@titan/common';
import type { TitanDocument } from '../document/titan-document.js';
import type { GfxPath, GfxImage } from '../graphics/gfx-engine.js';

const log = createLogger('framework:scripting');

// ═══════════════════════════════════════════════════════════════════════════════
// Script Types
// ═══════════════════════════════════════════════════════════════════════════════

export interface Script {
  id: string;
  name: string;
  code: string;
  language: 'javascript' | 'typescript';
  author: string;
  description: string;
  createdAt: string;
  lastRunAt: string | null;
  runCount: number;
  lastError: string | null;
  isRunning: boolean;
}

export interface ScriptContext {
  document: TitanDocument | null;
  console: { log: (...args: unknown[]) => void; error: (...args: unknown[]) => void; warn: (...args: unknown[]) => void };
  setTimeout: typeof setTimeout;
  setInterval: typeof setInterval;
  clearTimeout: typeof clearTimeout;
  clearInterval: typeof clearInterval;
  fetch: typeof fetch;
  crypto: typeof crypto;
  JSON: typeof JSON;
  Math: typeof Math;
  Date: typeof Date;
  Array: typeof Array;
  Object: typeof Object;
  String: typeof String;
  Number: typeof Number;
  Boolean: typeof Boolean;
  RegExp: typeof RegExp;
  Uint8ClampedArray: typeof Uint8ClampedArray;
  parseInt: typeof parseInt;
  parseFloat: typeof parseFloat;
  isNaN: typeof isNaN;
  encodeURI: typeof encodeURI;
  decodeURI: typeof decodeURI;
}

export interface ScriptResult {
  success: boolean;
  output: string[];
  errors: string[];
  durationMs: number;
  returnVal?: unknown;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Script Engine
// ═══════════════════════════════════════════════════════════════════════════════

export class ScriptEngine extends EventEmitter {
  private readonly scripts = new Map<string, Script>();
  private document: TitanDocument | null = null;
  private readonly sandbox: Context;
  private maxExecutionMs = 30_000;

  constructor() {
    super();

    // Create a sandboxed context
    this.sandbox = createContext({
      console: {
        log: (...args: unknown[]) => log.info('script:log', args),
        error: (...args: unknown[]) => log.error('script:error', args),
        warn: (...args: unknown[]) => log.warn('script:warn', args),
      },
      setTimeout,
      setInterval,
      clearTimeout,
      clearInterval,
      fetch,
      crypto,
      JSON,
      Math,
      Date,
      Array,
      Object,
      String,
      Number,
      Boolean,
      RegExp,
      Uint8ClampedArray,
      parseInt,
      parseFloat,
      isNaN,
      encodeURI,
      decodeURI,
      encodeURI,
      decodeURI,
      Error,
      TypeError,
      RangeError,
      SyntaxError,
    });
  }

  setDocument(doc: TitanDocument): void {
    this.document = doc;
  }

  // ── Script management ──────────────────────────────────────────────────────
  createScript(name: string, code: string, options: {
    language?: 'javascript' | 'typescript';
    author?: string;
    description?: string;
  } = {}): Script {
    const script: Script = {
      id: randomUUID(),
      name,
      code,
      language: options.language ?? 'javascript',
      author: options.author ?? 'user',
      description: options.description ?? '',
      createdAt: new Date().toISOString(),
      lastRunAt: null,
      runCount: 0,
      lastError: null,
      isRunning: false,
    };

    this.scripts.set(script.id, script);
    log.info('Script created', { id: script.id, name });
    return script;
  }

  updateScript(scriptId: string, updates: Partial<Pick<Script, 'code' | 'name' | 'description'>>): boolean {
    const script = this.scripts.get(scriptId);
    if (!script) return false;
    Object.assign(script, updates);
    return true;
  }

  deleteScript(scriptId: string): boolean {
    return this.scripts.delete(scriptId);
  }

  getScript(scriptId: string): Script | undefined {
    return this.scripts.get(scriptId);
  }

  getAllScripts(): Script[] {
    return Array.from(this.scripts.values());
  }

  // ── Script execution ───────────────────────────────────────────────────────
  async runScript(scriptId: string): Promise<ScriptResult> {
    const script = this.scripts.get(scriptId);
    if (!script) throw new Error(`Script '${scriptId}' not found`);

    return this._executeScript(script);
  }

  async runCode(code: string, options: { timeout?: number } = {}): Promise<ScriptResult> {
    const script: Script = {
      id: 'inline',
      name: 'Inline Script',
      code,
      language: 'javascript',
      author: 'system',
      description: 'Inline execution',
      createdAt: new Date().toISOString(),
      lastRunAt: null,
      runCount: 0,
      lastError: null,
      isRunning: false,
    };

    return this._executeScript(script, options.timeout);
  }

  private async _executeScript(script: Script, timeoutMs?: number): Promise<ScriptResult> {
    const startTime = Date.now();
    const output: string[] = [];
    const errors: string[] = [];
    script.isRunning = true;
    script.lastError = null;

    try {
      // Build execution context with document API
      const execContext: Record<string, unknown> = {
        ...this.sandbox,
        document: this.document,
        // Convenience API for scripts
        api: {
          getDocument: () => this.document,
          getPaths: () => this.document?.paths ?? [],
          getImages: () => this.document?.images ?? [],
          addPath: (path: GfxPath) => this.document?.addPath(path),
          removePath: (id: string) => this.document?.removePath(id),
          addImage: (image: GfxImage) => this.document?.addImage(image),
          notify: (title: string, body: string) => {
            this.emit('notification', { title, body, source: script.id });
          },
          submitJob: (options: Record<string, unknown>) => {
            this.emit('job:submit', { ...options, scriptId: script.id });
            return `job-${Date.now()}`;
          },
        },
        // Output capture
        print: (...args: unknown[]) => {
          output.push(args.map(a => String(a)).join(' '));
        },
        printErr: (...args: unknown[]) => {
          errors.push(args.map(a => String(a)).join(' '));
        },
      };

      // Compile and run
      const wrappedCode = `(async function() { ${script.code} })()`;
      const vmScript = new (this._getScriptClass())(wrappedCode, { filename: `${script.name}.js` });

      const context = createContext(execContext, {
        name: `titan-script-${script.id}`,
      });

      const result = vmScript.runInContext(context, {
        timeout: timeoutMs ?? this.maxExecutionMs,
        displayErrors: true,
      });

      // Await if the script returns a promise
      const returnVal = result instanceof Promise ? await result : result;

      script.lastRunAt = new Date().toISOString();
      script.runCount++;

      return {
        success: true,
        output,
        errors,
        durationMs: Date.now() - startTime,
        returnVal,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      script.lastError = msg;
      errors.push(msg);

      return {
        success: false,
        output,
        errors,
        durationMs: Date.now() - startTime,
      };
    } finally {
      script.isRunning = false;
    }
  }

  private _getScriptClass(): typeof Script {
    // Dynamic import to avoid hard dependency
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return require('vm').Script;
    } catch {
      // Fallback for environments without vm
      return class MockScript {
        constructor(_code: string, _opts?: unknown) {}
        runInContext(_ctx: unknown, _opts?: unknown) { return undefined; }
      } as unknown as typeof Script;
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Built-in Script Templates
// ═══════════════════════════════════════════════════════════════════════════════

export const SCRIPT_TEMPLATES = [
  {
    name: 'Batch Color Convert',
    description: 'Convert all paths in a document from one color space to another',
    code: `const paths = api.getPaths();
print('Found ' + paths.length + ' paths');
for (const path of paths) {
  if (path.fillColor) {
    // Example: desaturate
    const avg = (path.fillColor.r + path.fillColor.g + path.fillColor.b) / 3;
    path.fillColor.r = avg;
    path.fillColor.g = avg;
    path.fillColor.b = avg;
  }
}
print('Color conversion complete');`,
  },
  {
    name: 'Job Auto-Submit',
    description: 'Automatically submit cut paths as a new job',
    code: `const doc = api.getDocument();
const cutPaths = doc.getCutPaths();
if (cutPaths.length === 0) {
  print('No cut paths found');
} else {
  const jobId = api.submitJob({
    type: 'cut',
    paths: cutPaths,
    settings: { bladeOffset: 0.25, overcut: 0.5 }
  });
  print('Job submitted: ' + jobId);
}`,
  },
  {
    name: 'Inventory Check',
    description: 'Check substrate inventory before printing',
    code: `try {
  const response = await fetch('http://localhost:50057/api/inventory');
  const data = await response.json();
  print('Available substrates: ' + data.substrates.length);
  for (const sub of data.substrates) {
    print('  - ' + sub.name + ': ' + sub.remainingMeters + 'm');
  }
} catch (e) {
  printErr('Failed to check inventory: ' + e.message);
}`,
  },
];
