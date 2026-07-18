// ─────────────────────────────────────────────────────────────────────────────
// ERP Integration API — Bridges Titan Production Suite with enterprise ERP
// systems (SAP, Oracle, NetSuite, QuickBooks, etc.). Provides import/export
// of jobs, inventory, and cost data in standard formats.
// ─────────────────────────────────────────────────────────────────────────────

import express from 'express';
import { createLogger, generateId, now, sleep } from '@titan/common';

const log = createLogger('erp-api');

// ── Interfaces ───────────────────────────────────────────────────────────────

export type ERPSystemType = 'sap' | 'oracle' | 'netsuite' | 'quickbooks' | 'custom';
export type SyncDirection = 'push' | 'pull' | 'bidirectional';
export type SyncStatus = 'connected' | 'disconnected' | 'error';
export type TransformType = 'none' | 'date-iso8601' | 'currency-cents-to-decimals' | 'uppercase';

export interface FieldMapping {
  titanField: string;
  erpField: string;
  transform?: TransformType;
}

export interface ERPSystem {
  id: string;
  name: string;
  type: ERPSystemType;
  baseUrl: string;
  apiKey?: string;
  lastSyncAt?: string;
  syncStatus: SyncStatus;
  syncDirection: SyncDirection;
  mappings: FieldMapping[];
}

export interface SyncRequest {
  systemId: string;
  direction: 'push' | 'pull';
  jobIds?: string[];
  dateRange?: { from: string; to: string };
}

export interface SyncError {
  jobId: string;
  error: string;
}

export interface SyncResult {
  syncId: string;
  systemId: string;
  direction: string;
  jobsSynced: number;
  jobsFailed: number;
  errors: SyncError[];
  duration: number;
  timestamp: string;
}

export interface SyncHistoryEntry {
  syncId: string;
  systemId: string;
  systemName: string;
  direction: string;
  jobsSynced: number;
  jobsFailed: number;
  errors: SyncError[];
  duration: number;
  timestamp: string;
  status: 'success' | 'partial' | 'failed';
}

export interface InventoryItem {
  id: string;
  name: string;
  type: 'substrate' | 'ink';
  sku: string;
  quantity: number;
  unit: string;
  reorderPoint: number;
  costPerUnitCents: number;
  location: string;
  lastUpdated: string;
}

export interface JournalEntry {
  jobId: string;
  date: string;
  materialCostCents: number;
  inkCostCents: number;
  laborCostCents: number;
  totalCostCents: number;
  glAccount?: string;
  costCenter?: string;
  description: string;
}

export interface CostExport {
  exportId: string;
  journalEntries: JournalEntry[];
  totalAmountCents: number;
  currency: string;
  exportedAt: string;
}

export interface CostRate {
  category: string;
  code: string;
  rateCents: number;
  unit: string;
  currency: string;
  effectiveFrom: string;
  effectiveTo?: string;
}

export interface ERPWebhook {
  id: string;
  url: string;
  events: string[];
  active: boolean;
  secret: string;
  lastTriggeredAt?: string;
  failureCount: number;
}

interface TitanJob {
  id: string;
  title: string;
  status: string;
  type: string;
  deviceId?: string;
  priority: string;
  materialType: string;
  cost?: {
    materialCostCents: number;
    inkCostCents: number;
    labourCostCents: number;
    totalCostCents: number;
    currency: string;
  };
  durationMinutes: number;
  cutDistanceMeters: number;
  inkConsumedMl: number;
  startedAt?: string;
  createdAt: string;
  completedAt?: string;
}

// ── Transformation Layer ─────────────────────────────────────────────────────

export function transformDate(value: string, direction: 'toErp' | 'fromErp'): string {
  if (direction === 'toErp') {
    const d = new Date(value);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  const parts = value.split(/[/\-.]/);
  if (parts.length === 3) {
    const mm = parts[0]!;
    const dd = parts[1]!;
    let yyyy = parts[2]!;
    if (yyyy.length === 2) yyyy = '20' + yyyy;
    return `${yyyy}-${mm}-${dd}T00:00:00.000Z`;
  }
  return value;
}

export function transformCurrency(value: number, direction: 'toErp' | 'fromErp'): number {
  if (direction === 'toErp') {
    return Math.round(value) / 100;
  }
  return Math.round(value * 100);
}

export function transformJobToERP(
  job: TitanJob,
  mappings: FieldMapping[],
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const mapping of mappings) {
    const raw = (job as unknown as Record<string, unknown>)[mapping.titanField];
    if (raw === undefined) continue;
    let transformed: unknown = raw;
    switch (mapping.transform) {
      case 'date-iso8601':
        transformed = typeof raw === 'string' ? transformDate(raw, 'toErp') : raw;
        break;
      case 'currency-cents-to-decimals':
        transformed = typeof raw === 'number' ? transformCurrency(raw, 'toErp') : raw;
        break;
      case 'uppercase':
        transformed = typeof raw === 'string' ? raw.toUpperCase() : raw;
        break;
      default:
        transformed = raw;
    }
    result[mapping.erpField] = transformed;
  }
  if (job.cost) {
    const costMappings = mappings.filter(m => m.titanField.startsWith('cost.'));
    if (costMappings.length === 0) {
      result['MATERIAL_COST'] = transformCurrency(job.cost.materialCostCents, 'toErp');
      result['INK_COST'] = transformCurrency(job.cost.inkCostCents, 'toErp');
      result['LABOR_COST'] = transformCurrency(job.cost.labourCostCents, 'toErp');
      result['TOTAL_COST'] = transformCurrency(job.cost.totalCostCents, 'toErp');
    }
  }
  result['TITAN_JOB_ID'] = job.id;
  return result;
}

export function transformERPToJob(
  erpData: Record<string, unknown>,
  mappings: FieldMapping[],
): TitanJob {
  const job: Partial<TitanJob> = {};
  for (const mapping of mappings) {
    const raw = erpData[mapping.erpField];
    if (raw === undefined) continue;
    let transformed: unknown = raw;
    switch (mapping.transform) {
      case 'date-iso8601':
        transformed = typeof raw === 'string' ? transformDate(raw, 'fromErp') : raw;
        break;
      case 'currency-cents-to-decimals':
        transformed = typeof raw === 'number' ? transformCurrency(raw, 'fromErp') : raw;
        break;
      case 'uppercase':
        transformed = typeof raw === 'string' ? raw.toUpperCase() : raw;
        break;
      default:
        transformed = raw;
    }
    (job as Record<string, unknown>)[mapping.titanField] = transformed;
  }
  if (!job.id) job.id = (erpData['TITAN_JOB_ID'] as string) ?? generateId();
  if (!job.title) job.title = (erpData['JOB_DESCRIPTION'] as string) ?? 'Imported Job';
  if (!job.status) job.status = 'completed';
  if (!job.type) job.type = 'print';
  if (!job.priority) job.priority = 'normal';
  if (!job.materialType) job.materialType = 'vinyl';
  if (!job.durationMinutes) job.durationMinutes = 0;
  if (!job.cutDistanceMeters) job.cutDistanceMeters = 0;
  if (!job.inkConsumedMl) job.inkConsumedMl = 0;
  if (!job.createdAt) job.createdAt = now();
  return job as TitanJob;
}

// ── Mock ERP Connector Interface ─────────────────────────────────────────────

export interface ERPConnector {
  testConnection(): Promise<boolean>;
  pushJobs(jobs: unknown[]): Promise<SyncResult>;
  pullJobs(dateRange: { from: string; to: string }): Promise<unknown[]>;
  getInventoryLevels(): Promise<InventoryItem[]>;
  pushCosts(entries: unknown[]): Promise<{ exported: number; errors: string[] }>;
  getCostRates(): Promise<CostRate[]>;
}

function simulateDelay(minMs: number, maxMs: number): Promise<void> {
  const ms = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
  return sleep(ms);
}

// ── SAP Business One Connector ───────────────────────────────────────────────

class SAPConnector implements ERPConnector {
  async testConnection(): Promise<boolean> {
    await simulateDelay(200, 500);
    return true;
  }

  async pushJobs(jobs: unknown[]): Promise<SyncResult> {
    const start = Date.now();
    await simulateDelay(150, 400);
    const failed = Math.random() < 0.08 ? 1 : 0;
    return {
      syncId: generateId(),
      systemId: '',
      direction: 'push',
      jobsSynced: jobs.length - failed,
      jobsFailed: failed,
      errors: failed > 0
        ? [{ jobId: (jobs[0] as Record<string, unknown>)['id'] as string ?? generateId(), error: 'SAP B1: ItemMaster data validation failed — missing MaterialGroup' }]
        : [],
      duration: Date.now() - start,
      timestamp: now(),
    };
  }

  async pullJobs(dateRange: { from: string; to: string }): Promise<unknown[]> {
    await simulateDelay(200, 500);
    const count = Math.floor(Math.random() * 5) + 1;
    return Array.from({ length: count }, (_, i) => ({
      DOCENTRY: 10000 + i,
      DOCNUM: `SAP-${2026}-${String(i).padStart(4, '0')}`,
      TITAN_JOB_ID: generateId(),
      ITEMDESCRIPTION: `SAP Production Order ${i + 1}`,
      PLANNEDQTY: Math.floor(Math.random() * 500) + 10,
      STARTDATE: dateRange.from,
      DUEDATE: dateRange.to,
      STATUS: 'R',
      WHSCODE: 'MAIN-WH',
      CURRENCY: 'USD',
      DOCTOTAL: Math.round(Math.random() * 50000) / 100,
    }));
  }

  async getInventoryLevels(): Promise<InventoryItem[]> {
    await simulateDelay(100, 300);
    return [
      { id: generateId(), name: 'Oracal 651 White Vinyl', type: 'substrate', sku: 'SAP-MAT-001', quantity: 47, unit: 'sqm', reorderPoint: 15, costPerUnitCents: 340, location: 'Warehouse A', lastUpdated: now() },
      { id: generateId(), name: 'Oracal 651 Black Vinyl', type: 'substrate', sku: 'SAP-MAT-002', quantity: 32, unit: 'sqm', reorderPoint: 15, costPerUnitCents: 340, location: 'Warehouse A', lastUpdated: now() },
      { id: generateId(), name: '3M IJ180Cv3 Cast Vinyl', type: 'substrate', sku: 'SAP-MAT-003', quantity: 8, unit: 'sqm', reorderPoint: 10, costPerUnitCents: 1200, location: 'Warehouse A', lastUpdated: now() },
      { id: generateId(), name: 'HP Latex Cyan 728ml', type: 'ink', sku: 'SAP-INK-C', quantity: 12, unit: 'cartridge', reorderPoint: 3, costPerUnitCents: 8500, location: 'Ink Storage', lastUpdated: now() },
      { id: generateId(), name: 'HP Latex Magenta 728ml', type: 'ink', sku: 'SAP-INK-M', quantity: 9, unit: 'cartridge', reorderPoint: 3, costPerUnitCents: 8500, location: 'Ink Storage', lastUpdated: now() },
      { id: generateId(), name: 'HP Latex Yellow 728ml', type: 'ink', sku: 'SAP-INK-Y', quantity: 14, unit: 'cartridge', reorderPoint: 3, costPerUnitCents: 8500, location: 'Ink Storage', lastUpdated: now() },
      { id: generateId(), name: 'HP Latex Black 728ml', type: 'ink', sku: 'SAP-INK-K', quantity: 6, unit: 'cartridge', reorderPoint: 3, costPerUnitCents: 7800, location: 'Ink Storage', lastUpdated: now() },
    ];
  }

  async pushCosts(entries: unknown[]): Promise<{ exported: number; errors: string[] }> {
    await simulateDelay(150, 400);
    return { exported: entries.length, errors: [] };
  }

  async getCostRates(): Promise<CostRate[]> {
    await simulateDelay(100, 250);
    return [
      { category: 'material', code: 'SAP-RATE-MAT', rateCents: 340, unit: 'sqm', currency: 'USD', effectiveFrom: '2026-01-01T00:00:00.000Z' },
      { category: 'ink', code: 'SAP-RATE-INK', rateCents: 580, unit: 'ml', currency: 'USD', effectiveFrom: '2026-01-01T00:00:00.000Z' },
      { category: 'labor', code: 'SAP-RATE-LAB', rateCents: 420, unit: 'hour', currency: 'USD', effectiveFrom: '2026-01-01T00:00:00.000Z' },
      { category: 'device', code: 'SAP-RATE-DEV', rateCents: 750, unit: 'hour', currency: 'USD', effectiveFrom: '2026-01-01T00:00:00.000Z' },
    ];
  }
}

// ── Oracle NetSuite Connector ────────────────────────────────────────────────

class OracleConnector implements ERPConnector {
  async testConnection(): Promise<boolean> {
    await simulateDelay(300, 500);
    return true;
  }

  async pushJobs(jobs: unknown[]): Promise<SyncResult> {
    const start = Date.now();
    await simulateDelay(200, 450);
    const failedJobs: Array<{ jobId: string; error: string }> = [];
    if (jobs.length > 2 && Math.random() < 0.15) {
      failedJobs.push({
        jobId: (jobs[0] as Record<string, unknown>)['id'] as string ?? generateId(),
        error: 'Oracle NS: Custom field "Titan_JobRef" exceeds max length of 60 chars',
      });
    }
    return {
      syncId: generateId(),
      systemId: '',
      direction: 'push',
      jobsSynced: jobs.length - failedJobs.length,
      jobsFailed: failedJobs.length,
      errors: failedJobs,
      duration: Date.now() - start,
      timestamp: now(),
    };
  }

  async pullJobs(dateRange: { from: string; to: string }): Promise<unknown[]> {
    await simulateDelay(250, 500);
    return [
      { id: `NS-${Date.now()}-001`, title: 'Oracle Work Order - Window Graphics', status: 'B', type: 'WorkOrder', subsidiary: 'Titan Print Co.', location: 'Plant A', startDate: dateRange.from, dueDate: dateRange.to, quantity: 250, unitCost: 4.75 },
      { id: `NS-${Date.now()}-002`, title: 'Oracle Work Order - Fleet Wrap', status: 'B', type: 'WorkOrder', subsidiary: 'Titan Print Co.', location: 'Plant A', startDate: dateRange.from, dueDate: dateRange.to, quantity: 12, unitCost: 89.00 },
      { id: `NS-${Date.now()}-003`, title: 'Oracle Work Order - Sign Board', status: 'A', type: 'WorkOrder', subsidiary: 'Titan Print Co.', location: 'Plant B', startDate: dateRange.from, dueDate: dateRange.to, quantity: 50, unitCost: 22.50 },
    ];
  }

  async getInventoryLevels(): Promise<InventoryItem[]> {
    await simulateDelay(150, 350);
    return [
      { id: generateId(), name: 'Oracal 651 White Vinyl', type: 'substrate', sku: 'NS-SUB-100', quantity: 52, unit: 'sqm', reorderPoint: 20, costPerUnitCents: 335, location: 'NS Warehouse', lastUpdated: now() },
      { id: generateId(), name: 'Avery MPI 1105 Cast', type: 'substrate', sku: 'NS-SUB-101', quantity: 14, unit: 'sqm', reorderPoint: 10, costPerUnitCents: 1100, location: 'NS Warehouse', lastUpdated: now() },
      { id: generateId(), name: 'Eco-Solvent Cyan', type: 'ink', sku: 'NS-INK-200', quantity: 18, unit: 'cartridge', reorderPoint: 4, costPerUnitCents: 7200, location: 'NS Ink Room', lastUpdated: now() },
      { id: generateId(), name: 'Eco-Solvent Magenta', type: 'ink', sku: 'NS-INK-201', quantity: 11, unit: 'cartridge', reorderPoint: 4, costPerUnitCents: 7200, location: 'NS Ink Room', lastUpdated: now() },
      { id: generateId(), name: 'Laminate Film 54"', type: 'substrate', sku: 'NS-SUB-102', quantity: 3, unit: 'roll', reorderPoint: 5, costPerUnitCents: 4800, location: 'NS Warehouse', lastUpdated: now() },
    ];
  }

  async pushCosts(entries: unknown[]): Promise<{ exported: number; errors: string[] }> {
    await simulateDelay(200, 450);
    if (entries.length > 0 && Math.random() < 0.1) {
      return { exported: entries.length - 1, errors: ['Oracle NS: GL account 5000-PRINT requires secondary classification'] };
    }
    return { exported: entries.length, errors: [] };
  }

  async getCostRates(): Promise<CostRate[]> {
    await simulateDelay(150, 300);
    return [
      { category: 'material', code: 'NS-RATE-VINYL', rateCents: 335, unit: 'sqm', currency: 'USD', effectiveFrom: '2026-01-01T00:00:00.000Z' },
      { category: 'ink', code: 'NS-RATE-ECOSOL', rateCents: 520, unit: 'ml', currency: 'USD', effectiveFrom: '2026-01-01T00:00:00.000Z' },
      { category: 'labor', code: 'NS-RATE-LABOR', rateCents: 380, unit: 'hour', currency: 'USD', effectiveFrom: '2026-01-01T00:00:00.000Z' },
    ];
  }
}

// ── QuickBooks Enterprise Connector ──────────────────────────────────────────

class QuickBooksConnector implements ERPConnector {
  async testConnection(): Promise<boolean> {
    await simulateDelay(100, 250);
    return true;
  }

  async pushJobs(jobs: unknown[]): Promise<SyncResult> {
    const start = Date.now();
    await simulateDelay(100, 300);
    return {
      syncId: generateId(),
      systemId: '',
      direction: 'push',
      jobsSynced: jobs.length,
      jobsFailed: 0,
      errors: [],
      duration: Date.now() - start,
      timestamp: now(),
    };
  }

  async pullJobs(dateRange: { from: string; to: string }): Promise<unknown[]> {
    await simulateDelay(100, 300);
    return [
      { TxnID: `QB-${Date.now()}`, RefNumber: `INV-${10200 + Math.floor(Math.random() * 100)}`, TxnDate: dateRange.from, DueDate: dateRange.to, CustomerRef: { FullName: 'ABC Corporation' }, Memo: 'Vehicle wrap production order', ItemLineDetail: { ItemRef: { FullName: 'Vehicle Wrap Service' }, Qty: 1, Rate: 895.00, Amount: 895.00 } },
      { TxnID: `QB-${Date.now() + 1}`, RefNumber: `INV-${10250 + Math.floor(Math.random() * 100)}`, TxnDate: dateRange.from, DueDate: dateRange.to, CustomerRef: { FullName: 'Downtown Retail Inc.' }, Memo: 'Window decal batch', ItemLineDetail: { ItemRef: { FullName: 'Print Service' }, Qty: 24, Rate: 18.50, Amount: 444.00 } },
    ];
  }

  async getInventoryLevels(): Promise<InventoryItem[]> {
    await simulateDelay(80, 200);
    return [
      { id: generateId(), name: 'Oracal 651 White', type: 'substrate', sku: 'QB-VINYL-W', quantity: 60, unit: 'sqm', reorderPoint: 20, costPerUnitCents: 330, location: 'Main Studio', lastUpdated: now() },
      { id: generateId(), name: 'Oracal 651 Black', type: 'substrate', sku: 'QB-VINYL-B', quantity: 28, unit: 'sqm', reorderPoint: 20, costPerUnitCents: 330, location: 'Main Studio', lastUpdated: now() },
      { id: generateId(), name: 'Epson UltraChrome Cyan', type: 'ink', sku: 'QB-INK-UC', quantity: 7, unit: 'cartridge', reorderPoint: 2, costPerUnitCents: 6800, location: 'Ink Cabinet', lastUpdated: now() },
      { id: generateId(), name: 'Epson UltraChrome Black', type: 'ink', sku: 'QB-INK-UB', quantity: 4, unit: 'cartridge', reorderPoint: 2, costPerUnitCents: 6200, location: 'Ink Cabinet', lastUpdated: now() },
    ];
  }

  async pushCosts(entries: unknown[]): Promise<{ exported: number; errors: string[] }> {
    await simulateDelay(80, 200);
    return { exported: entries.length, errors: [] };
  }

  async getCostRates(): Promise<CostRate[]> {
    await simulateDelay(80, 200);
    return [
      { category: 'material', code: 'QB-RATE-MAT', rateCents: 330, unit: 'sqm', currency: 'USD', effectiveFrom: '2026-01-01T00:00:00.000Z' },
      { category: 'ink', code: 'QB-RATE-INK', rateCents: 500, unit: 'ml', currency: 'USD', effectiveFrom: '2026-01-01T00:00:00.000Z' },
      { category: 'labor', code: 'QB-RATE-LAB', rateCents: 360, unit: 'hour', currency: 'USD', effectiveFrom: '2026-01-01T00:00:00.000Z' },
    ];
  }
}

// ── Connector Factory ────────────────────────────────────────────────────────

function createConnector(type: ERPSystemType): ERPConnector {
  switch (type) {
    case 'sap': return new SAPConnector();
    case 'oracle': return new OracleConnector();
    case 'netsuite': return new OracleConnector();
    case 'quickbooks': return new QuickBooksConnector();
    default: return new QuickBooksConnector();
  }
}

// ── Seed Data ────────────────────────────────────────────────────────────────

function seedERPSystems(): ERPSystem[] {
  return [
    {
      id: generateId(),
      name: 'SAP Business One — Production Hub',
      type: 'sap',
      baseUrl: 'https://sap-prod.titancorp.internal:8443/api/v1',
      apiKey: 'sap-b1-••••••••••••',
      lastSyncAt: new Date(Date.now() - 2 * 3600000).toISOString(),
      syncStatus: 'connected',
      syncDirection: 'bidirectional',
      mappings: [
        { titanField: 'title', erpField: 'ItemDescription', transform: 'uppercase' },
        { titanField: 'createdAt', erpField: 'DocDate', transform: 'date-iso8601' },
        { titanField: 'cost.totalCostCents', erpField: 'DocTotal', transform: 'currency-cents-to-decimals' },
        { titanField: 'priority', erpField: 'PriorityCode', transform: 'none' },
        { titanField: 'materialType', erpField: 'MaterialGroup', transform: 'uppercase' },
      ],
    },
    {
      id: generateId(),
      name: 'QuickBooks Enterprise — Accounting',
      type: 'quickbooks',
      baseUrl: 'https://quickbooks.api.intuit.com/v3/company/12345678',
      apiKey: 'qb-enterprise-••••••••',
      lastSyncAt: new Date(Date.now() - 6 * 3600000).toISOString(),
      syncStatus: 'connected',
      syncDirection: 'push',
      mappings: [
        { titanField: 'title', erpField: 'ItemRef.FullName' },
        { titanField: 'createdAt', erpField: 'TxnDate', transform: 'date-iso8601' },
        { titanField: 'cost.totalCostCents', erpField: 'Amount', transform: 'currency-cents-to-decimals' },
        { titanField: 'status', erpField: 'TxnStatus' },
        { titanField: 'id', erpField: 'ExternalId' },
      ],
    },
  ];
}

function seedSyncHistory(systems: ERPSystem[]): SyncHistoryEntry[] {
  const entries: SyncHistoryEntry[] = [];
  const nowMs = Date.now();
  const thirtyDaysMs = 30 * 86400000;
  const statuses: Array<'success' | 'partial' | 'failed'> = ['success', 'success', 'success', 'success', 'partial', 'failed'];

  for (let i = 0; i < 10; i++) {
    const system = systems[i % systems.length]!;
    const ageMs = Math.floor((i / 10) * thirtyDaysMs);
    const direction = i % 3 === 0 ? 'pull' : 'push';
    const baseSynced = Math.floor(Math.random() * 20) + 5;
    const status = statuses[Math.floor(Math.random() * statuses.length)]!;
    const failed = status === 'failed' ? baseSynced : status === 'partial' ? Math.floor(Math.random() * 3) + 1 : 0;
    const synced = baseSynced - failed;
    const errors: SyncError[] = [];
    for (let e = 0; e < failed; e++) {
      errors.push({ jobId: generateId(), error: pickSyncError(system.type) });
    }

    entries.push({
      syncId: generateId(),
      systemId: system.id,
      systemName: system.name,
      direction,
      jobsSynced: synced,
      jobsFailed: failed,
      errors,
      duration: Math.floor(Math.random() * 4000) + 500,
      timestamp: new Date(nowMs - thirtyDaysMs + ageMs).toISOString(),
      status,
    });
  }

  entries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return entries;
}

function pickSyncError(systemType: ERPSystemType): string {
  const sapErrors = [
    'SAP B1: Business Partner not found for JobRef',
    'SAP B1: Price list mismatch — item not in current price list',
    'SAP B1: Warehouse code invalid for this transaction type',
    'SAP B1: Duplicate entry detected — job already synced',
  ];
  const oracleErrors = [
    'Oracle NS: Insufficient permissions on CustomRecord type',
    'Oracle NS: Mandatory subsidiary field missing',
    'Oracle NS: Account period closed — cannot post journal entry',
  ];
  const qbErrors = [
    'QB: Account not found for specified GL code',
    'QB: Item service date conflict',
  ];
  switch (systemType) {
    case 'sap': return sapErrors[Math.floor(Math.random() * sapErrors.length)]!;
    case 'oracle': case 'netsuite': return oracleErrors[Math.floor(Math.random() * oracleErrors.length)]!;
    default: return qbErrors[Math.floor(Math.random() * qbErrors.length)]!;
  }
}

function seedWebhooks(): ERPWebhook[] {
  return [
    { id: generateId(), url: 'https://hooks.slack.com/services/T00/B00/titan-erp-job-done', events: ['job.completed', 'job.failed'], active: true, secret: 'whsec-••••••••••••', lastTriggeredAt: new Date(Date.now() - 3600000).toISOString(), failureCount: 0 },
    { id: generateId(), url: 'https://erp-webhook.internal:8080/inventory-alert', events: ['inventory.low'], active: true, secret: 'whsec-••••••••••••', lastTriggeredAt: new Date(Date.now() - 7200000).toISOString(), failureCount: 2 },
    { id: generateId(), url: 'https://accounting.firm.com/api/titan/cost-sync', events: ['cost.updated', 'job.completed'], active: false, secret: 'whsec-••••••••••••', failureCount: 5 },
  ];
}

function seedCostExports(): CostExport[] {
  const exports: CostExport[] = [];
  const nowMs = Date.now();
  const thirtyDaysMs = 30 * 86400000;
  const glAccounts = ['5000-MATERIALS', '5001-INK-SUPPLIES', '5002-LABOR-PROD'];
  const costCenters = ['CC-PRINT', 'CC-CUT', 'CC-FINISH'];

  for (let i = 0; i < 14; i++) {
    const ageMs = Math.floor((i / 14) * thirtyDaysMs);
    const entryCount = Math.floor(Math.random() * 5) + 2;
    const entries: JournalEntry[] = [];
    let totalCents = 0;

    for (let e = 0; e < entryCount; e++) {
      const materialCost = Math.floor(Math.random() * 3000) + 200;
      const inkCost = Math.floor(Math.random() * 800) + 100;
      const laborCost = Math.floor(Math.random() * 1500) + 300;
      const total = materialCost + inkCost + laborCost;
      totalCents += total;
      entries.push({
        jobId: generateId(),
        date: new Date(nowMs - thirtyDaysMs + ageMs).toISOString(),
        materialCostCents: materialCost,
        inkCostCents: inkCost,
        laborCostCents: laborCost,
        totalCostCents: total,
        glAccount: glAccounts[e % glAccounts.length],
        costCenter: costCenters[e % costCenters.length],
        description: `Production cost — Job batch ${i + 1}.${e + 1}`,
      });
    }

    exports.push({
      exportId: generateId(),
      journalEntries: entries,
      totalAmountCents: totalCents,
      currency: 'USD',
      exportedAt: new Date(nowMs - thirtyDaysMs + ageMs).toISOString(),
    });
  }

  exports.sort((a, b) => new Date(b.exportedAt).getTime() - new Date(a.exportedAt).getTime());
  return exports;
}

// ── In-Memory State ──────────────────────────────────────────────────────────

const systems: ERPSystem[] = seedERPSystems();
const syncHistory: SyncHistoryEntry[] = seedSyncHistory(systems);
const webhooks: ERPWebhook[] = seedWebhooks();
const costExports: CostExport[] = seedCostExports();
const connectors = new Map<string, ERPConnector>();

for (const sys of systems) {
  connectors.set(sys.id, createConnector(sys.type));
}

// ── Mock Jobs for Sync Operations ────────────────────────────────────────────

function generateMockJobs(count: number): TitanJob[] {
  const statuses = ['completed', 'completed', 'completed', 'failed', 'queued'];
  const types = ['print', 'cut', 'print-and-cut'];
  const priorities = ['low', 'normal', 'normal', 'high', 'urgent'];
  const materials = ['vinyl', 'canvas', 'paper', 'film', 'acrylic'];

  return Array.from({ length: count }, (_, i) => {
    const materialCost = Math.floor(Math.random() * 4000) + 200;
    const inkCost = Math.floor(Math.random() * 800) + 50;
    const laborCost = Math.floor(Math.random() * 2000) + 200;
    return {
      id: generateId(),
      title: `Production Job #${1000 + i}`,
      status: statuses[Math.floor(Math.random() * statuses.length)]!,
      type: types[Math.floor(Math.random() * types.length)]!,
      priority: priorities[Math.floor(Math.random() * priorities.length)]!,
      materialType: materials[Math.floor(Math.random() * materials.length)]!,
      cost: {
        materialCostCents: materialCost,
        inkCostCents: inkCost,
        labourCostCents: laborCost,
        totalCostCents: materialCost + inkCost + laborCost,
        currency: 'USD',
      },
      durationMinutes: Math.floor(Math.random() * 120) + 15,
      cutDistanceMeters: Math.random() * 20,
      inkConsumedMl: Math.random() * 60,
      createdAt: new Date(Date.now() - Math.floor(Math.random() * 86400000 * 7)).toISOString(),
      completedAt: now(),
    };
  });
}

// ── Request Validation Helpers ───────────────────────────────────────────────

function validateBody(body: unknown, requiredFields: string[]): { valid: boolean; missing: string[] } {
  if (typeof body !== 'object' || body === null) return { valid: false, missing: requiredFields };
  const record = body as Record<string, unknown>;
  const missing = requiredFields.filter(f => record[f] === undefined || record[f] === null || record[f] === '');
  return { valid: missing.length === 0, missing };
}

// ── Router Factory ───────────────────────────────────────────────────────────

export function createERPRouter(): express.Router {
  const router = express.Router();

  // ── ERP System Configuration ─────────────────────────────────────────────

  router.get('/api/erp/systems', (_req, res) => {
    log.info('GET /api/erp/systems');
    res.json({ systems, total: systems.length });
  });

  router.post('/api/erp/systems', (req, res) => {
    const validation = validateBody(req.body, ['name', 'type', 'baseUrl']);
    if (!validation.valid) {
      res.status(400).json({ error: 'Missing required fields', fields: validation.missing });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const systemType = body['type'] as string;
    if (!['sap', 'oracle', 'netsuite', 'quickbooks', 'custom'].includes(systemType)) {
      res.status(400).json({ error: 'Invalid ERP type', validTypes: ['sap', 'oracle', 'netsuite', 'quickbooks', 'custom'] });
      return;
    }
    const newSystem: ERPSystem = {
      id: generateId(),
      name: body['name'] as string,
      type: systemType as ERPSystemType,
      baseUrl: body['baseUrl'] as string,
      apiKey: (body['apiKey'] as string) ?? undefined,
      syncStatus: 'disconnected',
      syncDirection: (body['syncDirection'] as SyncDirection) ?? 'push',
      mappings: (body['mappings'] as FieldMapping[]) ?? [],
    };
    systems.push(newSystem);
    connectors.set(newSystem.id, createConnector(newSystem.type));
    log.info('ERP system registered', { id: newSystem.id, name: newSystem.name, type: newSystem.type });
    res.status(201).json(newSystem);
  });

  router.delete('/api/erp/systems/:id', (req, res) => {
    const idx = systems.findIndex(s => s.id === req.params['id']);
    if (idx === -1) {
      res.status(404).json({ error: 'ERP system not found' });
      return;
    }
    const removed = systems.splice(idx, 1)[0]!;
    connectors.delete(removed.id);
    log.info('ERP system removed', { id: removed.id, name: removed.name });
    res.json({ deleted: removed.id, name: removed.name });
  });

  router.post('/api/erp/systems/:id/test', async (req, res) => {
    const system = systems.find(s => s.id === req.params['id']);
    if (!system) {
      res.status(404).json({ error: 'ERP system not found' });
      return;
    }
    const connector = connectors.get(system.id);
    if (!connector) {
      res.status(500).json({ error: 'No connector available for this system' });
      return;
    }
    try {
      const ok = await connector.testConnection();
      system.syncStatus = ok ? 'connected' : 'error';
      log.info('ERP connection test', { systemId: system.id, success: ok });
      res.json({ systemId: system.id, connected: ok, testedAt: now() });
    } catch (e) {
      system.syncStatus = 'error';
      log.error('ERP connection test failed', e instanceof Error ? e : undefined, { systemId: system.id });
      res.status(500).json({ error: 'Connection test failed', systemId: system.id });
    }
  });

  // ── Job Synchronization ──────────────────────────────────────────────────

  router.post('/api/erp/sync/jobs', async (req, res) => {
    const validation = validateBody(req.body, ['systemId', 'direction']);
    if (!validation.valid) {
      res.status(400).json({ error: 'Missing required fields', fields: validation.missing });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const systemId = body['systemId'] as string;
    const direction = body['direction'] as string;
    if (direction !== 'push' && direction !== 'pull') {
      res.status(400).json({ error: 'Direction must be "push" or "pull"' });
      return;
    }
    const system = systems.find(s => s.id === systemId);
    if (!system) {
      res.status(404).json({ error: 'ERP system not found' });
      return;
    }
    const connector = connectors.get(systemId);
    if (!connector) {
      res.status(500).json({ error: 'No connector for this system' });
      return;
    }

    const startMs = Date.now();
    try {
      let result: SyncResult;
      if (direction === 'push') {
        const jobIds = body['jobIds'] as string[] | undefined;
        const count = jobIds?.length ?? Math.floor(Math.random() * 8) + 3;
        const jobs = generateMockJobs(count);
        result = await connector.pushJobs(jobs);
        result.systemId = systemId;
      } else {
        const dateRange = (body['dateRange'] as { from: string; to: string }) ?? {
          from: new Date(Date.now() - 7 * 86400000).toISOString(),
          to: now(),
        };
        const pulled = await connector.pullJobs(dateRange);
        result = {
          syncId: generateId(),
          systemId,
          direction: 'pull',
          jobsSynced: pulled.length,
          jobsFailed: 0,
          errors: [],
          duration: Date.now() - startMs,
          timestamp: now(),
        };
      }
      system.lastSyncAt = result.timestamp;

      const historyEntry: SyncHistoryEntry = {
        ...result,
        systemName: system.name,
        status: result.jobsFailed === 0 ? 'success' : result.jobsSynced > 0 ? 'partial' : 'failed',
      };
      syncHistory.unshift(historyEntry);
      if (syncHistory.length > 100) syncHistory.pop();

      log.info('Job sync completed', { systemId, direction, synced: result.jobsSynced, failed: result.jobsFailed });
      res.json(result);
    } catch (e) {
      system.syncStatus = 'error';
      log.error('Job sync failed', e instanceof Error ? e : undefined, { systemId, direction });
      res.status(500).json({ error: 'Sync operation failed', systemId, direction });
    }
  });

  router.get('/api/erp/sync/jobs/history', (req, res) => {
    const limit = Math.min(parseInt(req.query['limit'] as string, 10) || 20, 100);
    const offset = parseInt(req.query['offset'] as string, 10) || 0;
    const systemFilter = req.query['systemId'] as string | undefined;

    let filtered = syncHistory;
    if (systemFilter) {
      filtered = filtered.filter(h => h.systemId === systemFilter);
    }
    const page = filtered.slice(offset, offset + limit);
    res.json({
      entries: page,
      total: filtered.length,
      limit,
      offset,
    });
  });

  router.post('/api/erp/sync/jobs/:jobId', async (req, res) => {
    const jobId = req.params['jobId'];
    const validation = validateBody(req.body, ['systemId', 'direction']);
    if (!validation.valid) {
      res.status(400).json({ error: 'Missing required fields', fields: validation.missing });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const systemId = body['systemId'] as string;
    const direction = body['direction'] as string;
    const system = systems.find(s => s.id === systemId);
    if (!system) {
      res.status(404).json({ error: 'ERP system not found' });
      return;
    }
    const connector = connectors.get(systemId);
    if (!connector) {
      res.status(500).json({ error: 'No connector for this system' });
      return;
    }

    const startMs = Date.now();
    try {
      let result: SyncResult;
      if (direction === 'push') {
        const jobs = generateMockJobs(1);
        jobs[0]!.id = jobId;
        result = await connector.pushJobs(jobs);
        result.systemId = systemId;
      } else {
        const pulled = await connector.pullJobs({
          from: new Date(Date.now() - 86400000).toISOString(),
          to: now(),
        });
        result = {
          syncId: generateId(),
          systemId,
          direction: 'pull',
          jobsSynced: pulled.length,
          jobsFailed: 0,
          errors: [],
          duration: Date.now() - startMs,
          timestamp: now(),
        };
      }

      const historyEntry: SyncHistoryEntry = {
        ...result,
        systemName: system.name,
        status: result.jobsFailed === 0 ? 'success' : result.jobsSynced > 0 ? 'partial' : 'failed',
      };
      syncHistory.unshift(historyEntry);
      system.lastSyncAt = result.timestamp;

      log.info('Single job sync', { jobId, systemId, direction, synced: result.jobsSynced });
      res.json(result);
    } catch (e) {
      log.error('Single job sync failed', e instanceof Error ? e : undefined, { jobId, systemId });
      res.status(500).json({ error: 'Sync failed', jobId, systemId });
    }
  });

  // ── Inventory Synchronization ────────────────────────────────────────────

  router.post('/api/erp/sync/inventory', async (req, res) => {
    const validation = validateBody(req.body, ['systemId']);
    if (!validation.valid) {
      res.status(400).json({ error: 'Missing required fields', fields: validation.missing });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const systemId = body['systemId'] as string;
    const system = systems.find(s => s.id === systemId);
    if (!system) {
      res.status(404).json({ error: 'ERP system not found' });
      return;
    }
    const connector = connectors.get(systemId);
    if (!connector) {
      res.status(500).json({ error: 'No connector for this system' });
      return;
    }

    try {
      const inventoryItems = body['items'] as InventoryItem[] | undefined;
      const pushCount = inventoryItems?.length ?? Math.floor(Math.random() * 10) + 5;
      const pushed = inventoryItems ?? generateInventoryPushItems(pushCount);
      const result = await connector.pushCosts(pushed);
      log.info('Inventory push', { systemId, pushed: result.exported, errors: result.errors.length });
      res.json({
        systemId,
        pushed: result.exported,
        errors: result.errors,
        timestamp: now(),
      });
    } catch (e) {
      log.error('Inventory push failed', e instanceof Error ? e : undefined, { systemId });
      res.status(500).json({ error: 'Inventory push failed', systemId });
    }
  });

  router.get('/api/erp/sync/inventory/levels', async (req, res) => {
    const systemId = req.query['systemId'] as string | undefined;
    const connectorsToQuery: Array<{ system: ERPSystem; connector: ERPConnector }> = [];

    if (systemId) {
      const system = systems.find(s => s.id === systemId);
      if (!system) {
        res.status(404).json({ error: 'ERP system not found' });
        return;
      }
      const connector = connectors.get(systemId);
      if (connector) connectorsToQuery.push({ system, connector });
    } else {
      for (const system of systems) {
        const connector = connectors.get(system.id);
        if (connector) connectorsToQuery.push({ system, connector });
      }
    }

    try {
      const allLevels: Array<{ systemId: string; systemName: string; items: InventoryItem[] }> = [];
      for (const entry of connectorsToQuery) {
        const items = await entry.connector.getInventoryLevels();
        allLevels.push({
          systemId: entry.system.id,
          systemName: entry.system.name,
          items,
        });
      }
      const totalItems = allLevels.reduce((s, l) => s + l.items.length, 0);
      const lowStockItems = allLevels.reduce(
        (s, l) => s + l.items.filter(i => i.quantity <= i.reorderPoint).length,
        0,
      );
      res.json({
        systems: allLevels,
        summary: { totalItems, lowStockItems, queriedSystems: allLevels.length },
        timestamp: now(),
      });
    } catch (e) {
      log.error('Inventory levels fetch failed', e instanceof Error ? e : undefined);
      res.status(500).json({ error: 'Failed to fetch inventory levels' });
    }
  });

  // ── Cost Data Exchange ───────────────────────────────────────────────────

  router.post('/api/erp/costs/export', async (req, res) => {
    const validation = validateBody(req.body, ['systemId', 'jobIds']);
    if (!validation.valid) {
      res.status(400).json({ error: 'Missing required fields', fields: validation.missing });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const systemId = body['systemId'] as string;
    const jobIds = body['jobIds'] as string[];
    const system = systems.find(s => s.id === systemId);
    if (!system) {
      res.status(404).json({ error: 'ERP system not found' });
      return;
    }
    const connector = connectors.get(systemId);
    if (!connector) {
      res.status(500).json({ error: 'No connector for this system' });
      return;
    }

    try {
      const glAccount = (body['glAccount'] as string) ?? '5000-PRODUCTION';
      const costCenter = (body['costCenter'] as string) ?? 'CC-MAIN';
      const journalEntries: JournalEntry[] = jobIds.map(jobId => {
        const materialCost = Math.floor(Math.random() * 3500) + 200;
        const inkCost = Math.floor(Math.random() * 900) + 50;
        const laborCost = Math.floor(Math.random() * 1800) + 200;
        return {
          jobId,
          date: now(),
          materialCostCents: materialCost,
          inkCostCents: inkCost,
          laborCostCents: laborCost,
          totalCostCents: materialCost + inkCost + laborCost,
          glAccount,
          costCenter,
          description: `Production cost — Job ${jobId}`,
        };
      });

      const totalAmountCents = journalEntries.reduce((s, e) => s + e.totalCostCents, 0);
      const pushResult = await connector.pushCosts(journalEntries);

      const exportRecord: CostExport = {
        exportId: generateId(),
        journalEntries: pushResult.errors.length > 0
          ? journalEntries.filter((_, i) => !pushResult.errors.some(e => e.includes(`[${i}]`)))
          : journalEntries,
        totalAmountCents,
        currency: 'USD',
        exportedAt: now(),
      };
      costExports.unshift(exportRecord);

      log.info('Cost export', { systemId, entries: journalEntries.length, totalCents: totalAmountCents });
      res.json({
        export: exportRecord,
        pushResult: { exported: pushResult.exported, errors: pushResult.errors },
      });
    } catch (e) {
      log.error('Cost export failed', e instanceof Error ? e : undefined, { systemId });
      res.status(500).json({ error: 'Cost export failed', systemId });
    }
  });

  router.get('/api/erp/costs/import', async (req, res) => {
    const systemId = req.query['systemId'] as string | undefined;
    const targetSystem = systemId
      ? systems.find(s => s.id === systemId)
      : systems[0];

    if (!targetSystem) {
      res.status(404).json({ error: 'ERP system not found' });
      return;
    }
    const connector = connectors.get(targetSystem.id);
    if (!connector) {
      res.status(500).json({ error: 'No connector for this system' });
      return;
    }

    try {
      const rates = await connector.getCostRates();
      log.info('Cost rates imported', { systemId: targetSystem.id, rateCount: rates.length });
      res.json({
        systemId: targetSystem.id,
        systemName: targetSystem.name,
        rates,
        importedAt: now(),
      });
    } catch (e) {
      log.error('Cost import failed', e instanceof Error ? e : undefined, { systemId: targetSystem.id });
      res.status(500).json({ error: 'Cost import failed', systemId: targetSystem.id });
    }
  });

  // ── Webhook Integration ──────────────────────────────────────────────────

  router.get('/api/erp/webhooks', (_req, res) => {
    log.info('GET /api/erp/webhooks');
    res.json({ webhooks, total: webhooks.length });
  });

  router.post('/api/erp/webhooks', (req, res) => {
    const validation = validateBody(req.body, ['url', 'events']);
    if (!validation.valid) {
      res.status(400).json({ error: 'Missing required fields', fields: validation.missing });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const url = body['url'] as string;
    const events = body['events'] as string[];
    const validEvents = ['job.completed', 'inventory.low', 'cost.updated', 'job.failed', 'sync.completed'];
    const invalidEvents = events.filter(e => !validEvents.includes(e));
    if (invalidEvents.length > 0) {
      res.status(400).json({ error: 'Invalid event types', invalidEvents, validEvents });
      return;
    }

    const webhook: ERPWebhook = {
      id: generateId(),
      url,
      events,
      active: (body['active'] as boolean) ?? true,
      secret: `whsec-${generateId().toLowerCase()}`,
      failureCount: 0,
    };
    webhooks.push(webhook);
    log.info('Webhook registered', { id: webhook.id, url, events });
    res.status(201).json(webhook);
  });

  router.delete('/api/erp/webhooks/:id', (req, res) => {
    const idx = webhooks.findIndex(w => w.id === req.params['id']);
    if (idx === -1) {
      res.status(404).json({ error: 'Webhook not found' });
      return;
    }
    const removed = webhooks.splice(idx, 1)[0]!;
    log.info('Webhook removed', { id: removed.id, url: removed.url });
    res.json({ deleted: removed.id, url: removed.url });
  });

  return router;
}

// ── Helper for inventory push ────────────────────────────────────────────────

function generateInventoryPushItems(count: number): InventoryItem[] {
  const substrateNames = ['Oracal 651 White', 'Oracal 651 Black', '3M IJ180Cv3', 'Avery MPI 1105', 'Laminate Film 54"'];
  const inkNames = ['Cyan Eco-Solvent', 'Magenta Eco-Solvent', 'Yellow Eco-Solvent', 'Black Eco-Solvent'];
  const items: InventoryItem[] = [];

  for (let i = 0; i < count; i++) {
    const isSubstrate = i < Math.ceil(count * 0.6);
    const namePool = isSubstrate ? substrateNames : inkNames;
    const name = namePool[i % namePool.length] ?? `Item ${i}`;
    items.push({
      id: generateId(),
      name,
      type: isSubstrate ? 'substrate' : 'ink',
      sku: `INV-${String(i).padStart(4, '0')}`,
      quantity: Math.floor(Math.random() * 50) + 1,
      unit: isSubstrate ? 'sqm' : 'cartridge',
      reorderPoint: isSubstrate ? 15 : 3,
      costPerUnitCents: isSubstrate ? Math.floor(Math.random() * 800) + 200 : Math.floor(Math.random() * 5000) + 6000,
      location: 'Main Warehouse',
      lastUpdated: now(),
    });
  }
  return items;
}
