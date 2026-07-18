// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

export type DocumentUnits = 'mm' | 'inch' | 'px';
export type ObjectType = 'path' | 'text' | 'image' | 'rect' | 'ellipse' | 'group' | 'barcode' | 'qr';
export type GuideOrientation = 'horizontal' | 'vertical';
export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten' | 'color-dodge' | 'color-burn' | 'hard-light' | 'soft-light' | 'difference' | 'exclusion' | 'hue' | 'saturation' | 'color' | 'luminosity';
export type AlignPosition = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export type ExportFormat = 'pdf' | 'png' | 'svg' | 'hpgl' | 'gpgl' | 'pdfx4';
export type ImportFormat = 'pdf' | 'ai' | 'svg' | 'eps' | 'dxf';
export type PreflightSeverity = 'error' | 'warning' | 'info';
export type CollabUserStatus = 'active' | 'idle' | 'away';
export type DeviceProxyType = 'printer' | 'cutter' | 'print-and-cut' | 'spectrophotometer';

export interface CanvasObject {
  id: string;
  type: ObjectType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  fill?: string;
  stroke?: string;
  strokeWidth: number;
  opacity: number;
  locked: boolean;
  selected: boolean;
  data: Record<string, unknown>;
}

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode: BlendMode;
  objects: CanvasObject[];
  printLayer: boolean;
  cutLayer: boolean;
}

export interface Guide {
  id: string;
  orientation: GuideOrientation;
  position: number;
  color: string;
}

export interface DocumentAction {
  type: string;
  description: string;
  timestamp: string;
  undoData: string;
  redoData: string;
}

export interface TitanDocument {
  id: string;
  name: string;
  filePath?: string;
  width: number;
  height: number;
  units: DocumentUnits;
  dpi: number;
  layers: Layer[];
  guides: Guide[];
  rulers: { horizontal: boolean; vertical: boolean };
  zoom: number;
  panX: number;
  panY: number;
  undoStack: DocumentAction[];
  redoStack: DocumentAction[];
  savedAt?: string;
  modifiedAt: string;
}

export interface Template {
  id: string;
  name: string;
  description: string;
  category: string;
  width: number;
  height: number;
  units: DocumentUnits;
  dpi: number;
  layers: Layer[];
  previewColor: string;
}

export interface PreflightIssue {
  id: string;
  severity: PreflightSeverity;
  category: string;
  message: string;
  objectId?: string;
  layerId?: string;
  suggestion?: string;
}

export interface CollabUser {
  id: string;
  name: string;
  color: string;
  status: CollabUserStatus;
  cursorX?: number;
  cursorY?: number;
  lockedObjectIds: string[];
  connectedAt: string;
}

export interface CollabChatMessage {
  id: string;
  userId: string;
  userName: string;
  content: string;
  timestamp: string;
}

export interface ColorSwatch {
  id: string;
  name: string;
  colorSpace: string;
  values: number[];
  hex: string;
  createdAt: string;
}

export interface PrintSettings {
  pageSize: string;
  margins: { top: number; right: number; bottom: number; left: number };
  copies: number;
  colorProfileId?: string;
  renderingIntent: string;
  scaling: 'fit' | 'fill' | 'none' | 'custom';
  customScalePercent?: number;
  tilePrinting: boolean;
  bleedMm: number;
  cropMarks: boolean;
  registrationMarks: boolean;
}

export interface CutExportSettings {
  format: 'hpgl2' | 'gpgl';
  bladeOffsetMm: number;
  overcutMm: number;
  speed: number;
  force: number;
  registrationMethod: 'none' | 'optical' | 'manual';
}

export interface DeviceProxyInfo {
  id: string;
  name: string;
  type: DeviceProxyType;
  vendor: string;
  model: string;
  protocol: string;
  address: string;
  connected: boolean;
  state: string;
}
