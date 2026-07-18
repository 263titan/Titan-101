// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

import { createLogger, generateId, now, JOB_UNDO_STACK_DEPTH } from '@titan/common';
import { app } from 'electron';
import type { BrowserWindow } from 'electron';
import path from 'path';
import type { TitanDocument, Template, CollabUser, CollabChatMessage, PrintSettings, ColorSwatch, CanvasObject, Layer, ObjectType } from './types';
import { BUILT_IN_TEMPLATES } from './templates';

const log = createLogger('plotsync');

// ── Application State ─────────────────────────────────────────────────────

let currentDocument: TitanDocument | null = null;
export const openDocuments = new Map<string, TitanDocument>();
export const recentFiles: string[] = [];
export const templates: Template[] = [...BUILT_IN_TEMPLATES];
export const customTemplatesPath = path.join(app.getPath('userData'), 'templates');
let mainWindow: BrowserWindow | null = null;

// Collaboration state (per document)
export const collabUsers = new Map<string, CollabUser[]>();
export const collabMessages = new Map<string, CollabChatMessage[]>();

// Print settings (persisted per document)
export const printSettingsStore = new Map<string, PrintSettings>();

// Color swatches
export const colorSwatches: ColorSwatch[] = [];

// ── Expose mutable singletons ─────────────────────────────────────────────

export function getCurrentDocument(): TitanDocument | null {
  return currentDocument;
}

export function setCurrentDocument(doc: TitanDocument | null): void {
  currentDocument = doc;
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}

export function setMainWindow(win: BrowserWindow | null): void {
  mainWindow = win;
}

// ── Helper Factories ──────────────────────────────────────────────────────

export function createDefaultLayer(name: string, printLayer: boolean, cutLayer: boolean): Layer {
  return {
    id: generateId(),
    name,
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: 'normal',
    objects: [],
    printLayer,
    cutLayer,
  };
}

export function createDefaultDocument(overrides?: Partial<TitanDocument>): TitanDocument {
  const timestamp = now();
  return {
    id: generateId(),
    name: 'Untitled',
    width: 210,
    height: 297,
    units: 'mm',
    dpi: 300,
    layers: [createDefaultLayer('Layer 1', true, false)],
    guides: [],
    rulers: { horizontal: true, vertical: true },
    zoom: 1,
    panX: 0,
    panY: 0,
    undoStack: [],
    redoStack: [],
    modifiedAt: timestamp,
    ...overrides,
  };
}

export function createCanvasObject(type: ObjectType, x: number, y: number, w: number, h: number, extra?: Partial<CanvasObject>): CanvasObject {
  return {
    id: generateId(),
    type,
    x,
    y,
    width: w,
    height: h,
    rotation: 0,
    fill: '#000000',
    stroke: undefined,
    strokeWidth: 1,
    opacity: 1,
    locked: false,
    selected: false,
    data: {},
    ...extra,
  };
}

export function getActiveLayer(doc: TitanDocument): Layer | undefined {
  return doc.layers.find((l) => !l.locked && l.visible);
}

export function requireDocument(): TitanDocument {
  if (!currentDocument) throw new Error('No document is currently open');
  return currentDocument;
}

export function pushUndo(doc: TitanDocument, type: string, description: string): void {
  const snapshot = JSON.stringify({
    layers: doc.layers,
    guides: doc.guides,
    width: doc.width,
    height: doc.height,
  });
  doc.undoStack.push({
    type,
    description,
    timestamp: now(),
    undoData: snapshot,
    redoData: '',
  });
  if (doc.undoStack.length > JOB_UNDO_STACK_DEPTH) {
    doc.undoStack.shift();
  }
  doc.redoStack = [];
  doc.modifiedAt = now();
}
