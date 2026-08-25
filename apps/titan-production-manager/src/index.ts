/* eslint-disable @typescript-eslint/no-explicit-any */
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Titan Production Manager â€” Job Lifecycle Management Dashboard
// The COO's command center for the entire print operation.
// REST API + WebSocket server providing the backend for the production dashboard.
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

import express, {
  type NextFunction,
} from 'express';
import cors from 'cors';
import { createServer, type Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import {
  createLogger,
  generateId,
  now,
  type Job,
  type JobStatus,
  type JobType,
  type JobPriority,
  type JobCost,
  type JobAsset,
  type Device,
  type DeviceState,

  type InkLevel,
  type Substrate,
  type PaginatedResponse,
} from '@titan/common';

// â”€â”€ Logger â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const log = createLogger('production-manager');

// â”€â”€ Constants â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const PORT = 3001;

const VALID_STATUS_TRANSITIONS: Record<JobStatus, readonly JobStatus[]> = {
  draft: ['queued', 'cancelled'],
  queued: ['preflight', 'cancelled'],
  preflight: ['ripping', 'failed', 'cancelled'],
  ripping: ['printing', 'failed', 'cancelled'],
  printing: ['cutting', 'completed', 'failed', 'cancelled'],
  cutting: ['completed', 'failed', 'cancelled'],
  completed: [],
  failed: ['queued', 'cancelled'],
  cancelled: [],
};

const TERMINAL_STATUSES: readonly JobStatus[] = ['completed', 'cancelled'];

// â”€â”€ In-memory data stores â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const jobs = new Map<string, Job>();
const devices = new Map<string, Device>();
const substrates = new Map<string, Substrate>();
const deviceUtilization = new Map<string, { busyMs: number; idleMs: number; errorMs: number }>();
const jobHistory: { jobId: string; from: JobStatus; to: JobStatus; timestamp: string }[] = [];

// â”€â”€ WebSocket state â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const wsClients = new Set<WebSocket>();

function broadcastWSEvent(event: string, data: unknown): void {
  const payload = JSON.stringify({ event, data, timestamp: now() });
  for (const client of wsClients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

// â”€â”€ Response helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function respondSuccess<T>(res: any, data: T, status = 200): void {
  res.status(status).json({ success: true, data });
}

function respondError(res: any, message: string, status = 400): void {
  res.status(status).json({ success: false, error: message });
}

// â”€â”€ Seed data helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}



function minutesAgo(minutes: number): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - minutes);
  return d.toISOString();
}

function randomBetween(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

// â”€â”€ Seed devices â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function seedDevices(): void {
  const deviceList: Device[] = [
    {
      id: 'dev-roland-vg2-640',
      name: 'Roland VG2-640',
      vendor: 'Roland',
      model: 'VG2-640',
      type: 'printer',
      protocol: 'ethernet',
      address: '192.168.1.101',
      driverVersion: '3.2.1',
      status: {
        state: 'idle',
        inkLevels: [
          { channel: 'C', color: '#00aeef', percentRemaining: 78 },
          { channel: 'M', color: '#ec008c', percentRemaining: 72 },
          { channel: 'Y', color: '#fff200', percentRemaining: 81 },
          { channel: 'K', color: '#231f20', percentRemaining: 69 },
          { channel: 'Lc', color: '#6ad4e8', percentRemaining: 85 },
          { channel: 'Lm', color: '#f49ac2', percentRemaining: 80 },
        ],
        errorCodes: [],
        headTemperatureCelsius: 24.3,
        updatedAt: now(),
      },
      capabilities: {
        maxWidthMm: 1625,
        maxLengthMm: 50000,
        colorChannels: ['C', 'M', 'Y', 'K', 'Lc', 'Lm'],
        maxDpi: 1440,
        supportsCut: false,
        supportsPrint: true,
      },
      createdAt: daysAgo(180),
      updatedAt: daysAgo(0),
    },
    {
      id: 'dev-mimaki-jv300',
      name: 'Mimaki JV300-160',
      vendor: 'Mimaki',
      model: 'JV300-160',
      type: 'printer',
      protocol: 'ethernet',
      address: '192.168.1.102',
      driverVersion: '2.8.0',
      status: {
        state: 'busy',
        inkLevels: [
          { channel: 'C', color: '#00aeef', percentRemaining: 48 },
          { channel: 'M', color: '#ec008c', percentRemaining: 42 },
          { channel: 'Y', color: '#fff200', percentRemaining: 51 },
          { channel: 'K', color: '#231f20', percentRemaining: 38 },
          { channel: 'Lc', color: '#6ad4e8', percentRemaining: 55 },
          { channel: 'Lm', color: '#f49ac2', percentRemaining: 46 },
        ],
        currentJobId: undefined,
        jobProgress: 67,
        errorCodes: [],
        headTemperatureCelsius: 26.1,
        updatedAt: now(),
      },
      capabilities: {
        maxWidthMm: 1600,
        maxLengthMm: 50000,
        colorChannels: ['C', 'M', 'Y', 'K', 'Lc', 'Lm'],
        maxDpi: 1200,
        supportsCut: false,
        supportsPrint: true,
      },
      createdAt: daysAgo(200),
      updatedAt: daysAgo(0),
    },
    {
      id: 'dev-roland-gx24',
      name: 'Roland GX-24',
      vendor: 'Roland',
      model: 'GX-24',
      type: 'cutter',
      protocol: 'usb',
      address: 'USB001',
      driverVersion: '1.5.0',
      status: {
        state: 'idle',
        inkLevels: [],
        errorCodes: [],
        updatedAt: now(),
      },
      capabilities: {
        maxWidthMm: 610,
        maxLengthMm: 5000,
        colorChannels: [],
        maxDpi: 1800,
        supportsCut: true,
        supportsPrint: false,
      },
      createdAt: daysAgo(365),
      updatedAt: daysAgo(0),
    },
    {
      id: 'dev-hp-latex-700w',
      name: 'HP Latex 700W',
      vendor: 'HP',
      model: 'Latex 700W',
      type: 'printer',
      protocol: 'ethernet',
      address: '192.168.1.104',
      driverVersion: '51.4.0',
      status: {
        state: 'error',
        inkLevels: [
          { channel: 'C', color: '#00aeef', percentRemaining: 25 },
          { channel: 'M', color: '#ec008c', percentRemaining: 19 },
          { channel: 'Y', color: '#fff200', percentRemaining: 30 },
          { channel: 'K', color: '#231f20', percentRemaining: 18 },
        ],
        errorCodes: ['HEAD_CLEANING_REQUIRED'],
        updatedAt: now(),
      },
      capabilities: {
        maxWidthMm: 1372,
        maxLengthMm: 50000,
        colorChannels: ['C', 'M', 'Y', 'K'],
        maxDpi: 1200,
        supportsCut: false,
        supportsPrint: true,
      },
      createdAt: daysAgo(90),
      updatedAt: daysAgo(0),
    },
    {
      id: 'dev-graphtec-ce7000',
      name: 'Graphtec CE7000',
      vendor: 'Graphtec',
      model: 'CE7000',
      type: 'cutter',
      protocol: 'ethernet',
      address: '192.168.1.105',
      driverVersion: '4.7.0',
      status: {
        state: 'busy',
        inkLevels: [],
        jobProgress: 42,
        errorCodes: [],
        updatedAt: now(),
      },
      capabilities: {
        maxWidthMm: 1326,
        maxLengthMm: 50000,
        colorChannels: [],
        maxDpi: 1800,
        supportsCut: true,
        supportsPrint: false,
      },
      createdAt: daysAgo(150),
      updatedAt: daysAgo(0),
    },
  ];

  for (const device of deviceList) {
    devices.set(device.id, device);
    deviceUtilization.set(device.id, {
      busyMs: randomBetween(10000000, 60000000),
      idleMs: randomBetween(5000000, 20000000),
      errorMs: randomBetween(100000, 2000000),
    });
  }

  log.info('Seeded devices', { count: deviceList.length });
}

// â”€â”€ Seed substrates â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function seedSubstrates(): void {
  const substrateList: Substrate[] = [
    { id: 'sub-vinyl-gloss', name: 'Vinyl Glossy', type: 'vinyl', widthMm: 1372, costPerSqMeterCents: 420, notes: 'High-tack permanent adhesive' },
    { id: 'sub-vinyl-matte', name: 'Vinyl Matte', type: 'vinyl', widthMm: 1372, costPerSqMeterCents: 400, notes: 'Calendered vinyl, intermediate durability' },
    { id: 'sub-vinyl-cast', name: 'Vinyl Cast', type: 'vinyl', widthMm: 1372, costPerSqMeterCents: 680, notes: 'Premium cast film for vehicle wraps' },
    { id: 'sub-banner', name: 'Banner Material', type: 'banner', widthMm: 1600, costPerSqMeterCents: 210, notes: '13oz scrim banner, blockout' },
    { id: 'sub-canvas', name: 'Canvas', type: 'canvas', widthMm: 1067, costPerSqMeterCents: 890, notes: 'Poly-cotton blend, 370gsm' },
    { id: 'sub-paper-bond', name: 'Bond Paper', type: 'paper', widthMm: 914, costPerSqMeterCents: 85, notes: '75gsm white bond, plotter roll' },
    { id: 'sub-paper-photo', name: 'Photo Paper', type: 'paper', widthMm: 1067, costPerSqMeterCents: 560, notes: '270gsm glossy photo RC paper' },
    { id: 'sub-film-window', name: 'Window Film', type: 'film', widthMm: 1270, costPerSqMeterCents: 750, notes: 'Perforated window film, 60/40' },
    { id: 'sub-film-backlit', name: 'Backlit Film', type: 'film', widthMm: 1270, costPerSqMeterCents: 620, notes: 'Translucent PET film for lightboxes' },
    { id: 'sub-fabric', name: 'Fabric', type: 'fabric', widthMm: 1600, costPerSqMeterCents: 530, notes: '210gsm polyester, dye-sub compatible' },
  ];

  for (const sub of substrateList) {
    substrates.set(sub.id, sub);
  }

  log.info('Seeded substrates', { count: substrateList.length });
}

// â”€â”€ Seed jobs â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const JOB_TITLES: readonly string[] = [
  'Banner_BeachClub_2025', 'VehicleWrap_FleetUnit12', 'BusinessCards_MikeChen',
  'FloorGraphic_Lobby', 'WindowPerf_CafeMainSt', 'BacklitSign_MallKiosk',
  'Poster_QuakeExpo42', 'DecalSet_HardHats', 'RetractableBanner_TradeShow',
  'MenuCard_ItalianBistro', 'WallMural_OfficeLobby', 'WindowClings_RetailPromo',
  'VinylLettering_FleetUnit7', 'StreetBanner_CityArts', 'ExhibitPanel_Summit2025',
  'GiftCard_Holiday2025', 'YardSign_CampaignStop', 'TableTent_Brewery',
  'StepRepeat_VIPEvent', 'ConstructionFence_Site9', 'AFrameSidewalk_CafeBlue',
  'VehiclePartial_BusShelter', 'PopUpDisplay_Conference', 'DirectMail_CampaignQ3',
  'LabelRoll_BeverageCo', 'TentCanopy_Festival', 'Pillowcase_CollectorEd',
  'StickerSheet_LogoBundle', 'PosterSet_ArtGallery', 'WrapConcept_EVVan',
];

const JOB_FILENAMES: readonly string[] = [
  'Banner_BeachClub_2025.pdf', 'VehicleWrap_FleetUnit12.ai', 'BusinessCards_MikeChen.pdf',
  'FloorGraphic_Lobby.svg', 'WindowPerf_CafeMainSt.pdf', 'BacklitSign_MallKiosk.tiff',
  'Poster_QuakeExpo42.pdf', 'DecalSet_HardHats.ai', 'RetractableBanner_TradeShow.pdf',
  'MenuCard_ItalianBistro.pdf', 'WallMural_OfficeLobby.tiff', 'WindowClings_RetailPromo.svg',
  'VinylLettering_FleetUnit7.ai', 'StreetBanner_CityArts.pdf', 'ExhibitPanel_Summit2025.pdf',
  'GiftCard_Holiday2025.pdf', 'YardSign_CampaignStop.svg', 'TableTent_Brewery.pdf',
  'StepRepeat_VIPEvent.tiff', 'ConstructionFence_Site9.pdf', 'AFrameSidewalk_CafeBlue.ai',
  'VehiclePartial_BusShelter.pdf', 'PopUpDisplay_Conference.tiff', 'DirectMail_CampaignQ3.pdf',
  'LabelRoll_BeverageCo.pdf', 'TentCanopy_Festival.ai', 'Pillowcase_CollectorEd.tiff',
  'StickerSheet_LogoBundle.svg', 'PosterSet_ArtGallery.pdf', 'WrapConcept_EVVan.ai',
];

const DEVICE_IDS = ['dev-roland-vg2-640', 'dev-mimaki-jv300', 'dev-roland-gx24', 'dev-hp-latex-700w', 'dev-graphtec-ce7000'];

function createJobAsset(jobId: string, filename: string): JobAsset {
  return {
    id: generateId(),
    jobId,
    filename,
    filePath: `/uploads/${jobId}/${filename}`,
    contentType: filename.endsWith('.pdf') ? 'application/pdf'
      : filename.endsWith('.ai') ? 'application/illustrator'
      : filename.endsWith('.svg') ? 'image/svg+xml'
      : filename.endsWith('.tiff') ? 'image/tiff'
      : 'application/octet-stream',
    sizeBytes: randomBetween(500_000, 80_000_000),
    checksum: generateId(),
  };
}

function seedJobs(): void {
  const deviceIds = ['dev-roland-vg2-640', 'dev-mimaki-jv300', 'dev-roland-gx24', 'dev-hp-latex-700w', 'dev-graphtec-ce7000'];

  // Distribution: 200 completed, 40 in progress, 30 queued, 15 failed, 10 draft, 5 cancelled
  const statusDistribution: { status: JobStatus; count: number }[] = [
    { status: 'completed', count: 200 },
    { status: 'printing', count: 20 },
    { status: 'cutting', count: 10 },
    { status: 'ripping', count: 6 },
    { status: 'preflight', count: 4 },
    { status: 'queued', count: 30 },
    { status: 'failed', count: 15 },
    { status: 'draft', count: 10 },
    { status: 'cancelled', count: 5 },
  ];

  let jobIndex = 0;

  for (const { status, count } of statusDistribution) {
    for (let i = 0; i < count; i++) {
      const id = generateId();
      const titleIndex = jobIndex % JOB_TITLES.length;
      const title = JOB_TITLES[titleIndex]!;
      const filename = JOB_FILENAMES[titleIndex]!;
      const deviceIndex = jobIndex % deviceIds.length;
      const assignedDevice = deviceIds[deviceIndex]!;

      const types: readonly JobType[] = ['print', 'cut', 'print-and-cut'];
      const priorities: readonly JobPriority[] = ['low', 'normal', 'high', 'urgent'];
      const type = title.toLowerCase().includes('wrap') || title.toLowerCase().includes('mural')
        ? 'print-and-cut'
        : title.toLowerCase().includes('sign') || title.toLowerCase().includes('graphic') || title.toLowerCase().includes('label')
        ? 'print'
        : pickRandom(types);
      const priority = pickRandom(priorities);

      const createdAt = daysAgo(randomBetween(0, 7));
      let updatedAt = createdAt;
      let startedAt: string | undefined;
      let completedAt: string | undefined;
      let progressPercent: number | undefined;
      let cost: JobCost | undefined;
      let errorMessage: string | undefined;

      switch (status) {
        case 'completed': {
          const startDate = new Date(createdAt);
          startDate.setHours(startDate.getHours() + randomBetween(1, 6));
          startedAt = startDate.toISOString();
          const durationMinutes = randomBetween(5, 180);
          const endDate = new Date(startedAt);
          endDate.setMinutes(endDate.getMinutes() + durationMinutes);
          completedAt = endDate.toISOString();
          updatedAt = completedAt;
          progressPercent = 100;
          const materialCents = randomBetween(200, 8000);
          const inkCents = randomBetween(50, 3000);
          const labourCents = randomBetween(100, 5000);
          cost = {
            materialCostCents: materialCents,
            inkCostCents: inkCents,
            labourCostCents: labourCents,
            totalCostCents: materialCents + inkCents + labourCents,
            currency: 'USD',
          };
          break;
        }
        case 'printing':
          startedAt = minutesAgo(randomBetween(5, 120));
          updatedAt = now();
          progressPercent = randomBetween(15, 89);
          break;
        case 'cutting': {
          const printStart = minutesAgo(randomBetween(30, 180));
          startedAt = printStart;
          updatedAt = now();
          progressPercent = randomBetween(50, 95);
          break;
        }
        case 'ripping':
          startedAt = minutesAgo(randomBetween(1, 20));
          updatedAt = now();
          progressPercent = randomBetween(5, 40);
          break;
        case 'preflight':
          startedAt = minutesAgo(randomBetween(1, 10));
          updatedAt = now();
          progressPercent = randomBetween(10, 60);
          break;
        case 'queued':
          updatedAt = createdAt;
          break;
        case 'failed': {
          startedAt = minutesAgo(randomBetween(30, 500));
          const failDate = new Date(startedAt);
          failDate.setMinutes(failDate.getMinutes() + randomBetween(2, 30));
          updatedAt = failDate.toISOString();
          const errors = ['Ink delivery timeout', 'Media jam detected', 'Printhead alignment error', 'RIP memory overflow', 'Color profile not found'];
          errorMessage = pickRandom(errors);
          break;
        }
        case 'draft':
          updatedAt = createdAt;
          break;
        case 'cancelled':
          updatedAt = createdAt;
          break;
      }

      const metadata: Record<string, string> = {
        customer: pickRandom(['Beach Club Inc', 'Metro Fleet Services', 'Chen & Associates', 'Lobby Corp', 'Cafe Main St']),
        material: pickRandom(['vinyl-gloss', 'vinyl-matte', 'vinyl-cast', 'banner', 'canvas', 'photo-paper', 'window-film', 'fabric']),
        dimensions: pickRandom(['1200x800', '2400x1200', '600x400', '1800x900', '3000x1500']),
      };

      const job: Job = {
        id,
        title,
        status,
        type,
        deviceId: status === 'draft' || status === 'queued' ? undefined : assignedDevice,
        priority,
        assets: [createJobAsset(id, filename)],
        metadata,
        cost,
        progressPercent,
        errorMessage,
        createdAt,
        updatedAt,
        startedAt,
        completedAt,
      };

      jobs.set(id, job);
      jobHistory.push({ jobId: id, from: 'draft', to: status, timestamp: createdAt });

      jobIndex++;
    }
  }

  // Link printing jobs to devices
  for (const job of jobs.values()) {
    if (job.status === 'printing' && job.deviceId) {
      const device = devices.get(job.deviceId);
      if (device && device.status.state === 'busy') {
        device.status.currentJobId = job.id;
        device.status.jobProgress = job.progressPercent;
      }
    }
    if (job.status === 'cutting' && job.deviceId) {
      const device = devices.get(job.deviceId);
      if (device && device.status.state === 'busy') {
        device.status.currentJobId = job.id;
        device.status.jobProgress = job.progressPercent;
      }
    }
  }

  log.info('Seeded jobs', { count: jobs.size });
}

// â”€â”€ Validation helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function isValidStatusTransition(from: JobStatus, to: JobStatus): boolean {
  return VALID_STATUS_TRANSITIONS[from]!.includes(to);
}

function isTerminal(status: JobStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

function computeJobCost(job: Job): JobCost {
  const durationMs = job.startedAt && job.completedAt
    ? new Date(job.completedAt).getTime() - new Date(job.startedAt).getTime()
    : 0;
  const durationHours = durationMs / 3_600_000;
  const hourlyRateCents = 1200;
  const labourCents = Math.round(durationHours * hourlyRateCents);

  const dimensions = job.metadata['dimensions'];
  let areaSqMeters = 1;
  if (dimensions) {
    const parts = dimensions.split('x');
    if (parts.length === 2) {
      const w = Number(parts[0]);
      const h = Number(parts[1]);
      if (!isNaN(w) && !isNaN(h)) {
        areaSqMeters = (w * h) / 1_000_000;
      }
    }
  }
  const substrateName = job.metadata['material'] ?? 'vinyl-gloss';
  let substrateCostPerSqM = 420;
  for (const sub of substrates.values()) {
    if (sub.type === substrateName || sub.name.toLowerCase().includes(substrateName)) {
      substrateCostPerSqM = sub.costPerSqMeterCents;
      break;
    }
  }
  const materialCents = Math.round(areaSqMeters * substrateCostPerSqM);
  const inkCents = Math.round(areaSqMeters * 280);
  const totalCents = materialCents + inkCents + labourCents;

  return {
    materialCostCents: materialCents,
    inkCostCents: inkCents,
    labourCostCents: labourCents,
    totalCostCents: totalCents,
    currency: 'USD',
  };
}

// â”€â”€ Seed on startup â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function seedData(): void {
  seedDevices();
  seedSubstrates();
  seedJobs();
  log.info('Data seeding complete', {
    jobs: jobs.size,
    devices: devices.size,
    substrates: substrates.size,
  });
}

// â”€â”€ Express app setup â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function createApp(): express.Express {
  const app = express();

  app.use(cors());
  app.use(express.json());

  // â”€â”€ Health â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  app.get('/health', (_req: any, res: any) => {
    respondSuccess(res, {
      status: 'ok',
      service: 'titan-production-manager',
      timestamp: now(),
      jobsCount: jobs.size,
      devicesCount: devices.size,
    });
  });

  // â”€â”€ Dashboard summary â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  app.get('/api/dashboard', (_req: any, res: any) => {
    const today = new Date().toISOString().split('T')[0]!;
    let jobsToday = 0;
    let revenueTodayCents = 0;
    let completedToday = 0;
    let failedToday = 0;
    let inProgress = 0;
    let queued = 0;

    for (const job of jobs.values()) {
      if (job.createdAt.startsWith(today)) {
        jobsToday++;
      }
      if (job.completedAt?.startsWith(today) && job.cost) {
        revenueTodayCents += job.cost.totalCostCents;
        completedToday++;
      }
      if (job.updatedAt.startsWith(today) && job.status === 'failed') {
        failedToday++;
      }
      if (['printing', 'cutting', 'ripping', 'preflight'].includes(job.status)) {
        inProgress++;
      }
      if (job.status === 'queued') {
        queued++;
      }
    }

    let busyDevices = 0;
    let totalDevices = 0;
    for (const device of devices.values()) {
      totalDevices++;
      if (device.status.state === 'busy') busyDevices++;
    }

    const utilizationPct = totalDevices > 0 ? Math.round((busyDevices / totalDevices) * 100) : 0;

    const alerts: string[] = [];
    for (const device of devices.values()) {
      if (device.status.state === 'error') {
        alerts.push(`${device.name}: ${device.status.errorCodes.join(', ')}`);
      }
      for (const ink of device.status.inkLevels) {
        if (ink.percentRemaining < 20) {
          alerts.push(`${device.name} low ink: ${ink.channel} at ${ink.percentRemaining}%`);
        }
      }
    }

    respondSuccess(res, {
      jobsToday,
      revenueTodayCents,
      revenueTodayFormatted: `$${(revenueTodayCents / 100).toFixed(2)}`,
      completedToday,
      failedToday,
      inProgress,
      queueDepth: queued,
      deviceUtilization: utilizationPct,
      busyDevices,
      totalDevices,
      alerts,
      timestamp: now(),
    });
  });

  // â”€â”€ Jobs â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  // GET /api/jobs/stats (must be before /:id)
  app.get('/api/jobs/stats', (_req: any, res: any) => {
    const stats = {
      total: jobs.size,
      byStatus: {} as Record<JobStatus, number>,
      byType: {} as Record<JobType, number>,
      byDevice: {} as Record<string, number>,
    };

    for (const status of Object.keys(VALID_STATUS_TRANSITIONS) as JobStatus[]) {
      stats.byStatus[status] = 0;
    }
    for (const jType of ['print', 'cut', 'print-and-cut'] as JobType[]) {
      stats.byType[jType] = 0;
    }
    for (const devId of DEVICE_IDS) {
      stats.byDevice[devId] = 0;
    }

    for (const job of jobs.values()) {
      stats.byStatus[job.status]++;
      stats.byType[job.type]++;
      if (job.deviceId) {
        stats.byDevice[job.deviceId] = (stats.byDevice[job.deviceId] ?? 0) + 1;
      }
    }

    let totalRevenueCents = 0;
    let totalMaterialCents = 0;
    let totalInkCents = 0;
    let totalLabourCents = 0;
    for (const job of jobs.values()) {
      if (job.cost) {
        totalRevenueCents += job.cost.totalCostCents;
        totalMaterialCents += job.cost.materialCostCents;
        totalInkCents += job.cost.inkCostCents;
        totalLabourCents += job.cost.labourCostCents;
      }
    }

    respondSuccess(res, {
      ...stats,
      revenue: {
        totalCents: totalRevenueCents,
        materialCents: totalMaterialCents,
        inkCents: totalInkCents,
        labourCents: totalLabourCents,
      },
    });
  });

  // GET /api/jobs
  app.get('/api/jobs', (req: any, res: any) => {
    const {
      status,
      type,
      priority,
      deviceId,
      sort = 'createdAt',
      order = 'desc',
      page = '1',
      pageSize = '50',
      search,
    } = req.query;

    let filtered = Array.from(jobs.values());

    if (typeof status === 'string' && status) {
      filtered = filtered.filter((j) => j.status === status);
    }
    if (typeof type === 'string' && type) {
      filtered = filtered.filter((j) => j.type === type);
    }
    if (typeof priority === 'string' && priority) {
      filtered = filtered.filter((j) => j.priority === priority);
    }
    if (typeof deviceId === 'string' && deviceId) {
      filtered = filtered.filter((j) => j.deviceId === deviceId);
    }
    if (typeof search === 'string' && search) {
      const q = search.toLowerCase();
      filtered = filtered.filter((j) =>
        j.title.toLowerCase().includes(q) ||
        j.metadata['customer']?.toLowerCase().includes(q) ||
        j.assets.some((a) => a.filename.toLowerCase().includes(q))
      );
    }

    const sortField = sort as keyof Job;
    const sortOrder = order === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      const aVal = a[sortField];
      const bVal = b[sortField];
      if (typeof aVal === 'string' && typeof bVal === 'string') {
        return aVal.localeCompare(bVal) * sortOrder;
      }
      return 0;
    });

    const pageNum = Math.max(1, Number(page) || 1);
    const size = Math.min(200, Math.max(1, Number(pageSize) || 50));
    const total = filtered.length;
    const start = (pageNum - 1) * size;
    const items = filtered.slice(start, start + size);

    const response: PaginatedResponse<Job> = {
      items,
      total,
      page: pageNum,
      pageSize: size,
      hasMore: start + size < total,
    };

    respondSuccess(res, response);
  });

  // GET /api/jobs/:id
  app.get('/api/jobs/:id', (req: any, res: any) => {
    const job = jobs.get(req.params['id'] as string);
    if (!job) {
      respondError(res, 'Job not found', 404);
      return;
    }
    respondSuccess(res, job);
  });

  // POST /api/jobs
  app.post('/api/jobs', (req: any, res: any) => {
    const { title, type, priority, metadata, assets } = req.body as Partial<Job>;
    if (!title || !type || !priority) {
      respondError(res, 'title, type, and priority are required');
      return;
    }

    const validTypes: readonly JobType[] = ['print', 'cut', 'print-and-cut'];
    if (!validTypes.includes(type)) {
      respondError(res, `Invalid type. Must be one of: ${validTypes.join(', ')}`);
      return;
    }

    const validPriorities: readonly JobPriority[] = ['low', 'normal', 'high', 'urgent'];
    if (!validPriorities.includes(priority)) {
      respondError(res, `Invalid priority. Must be one of: ${validPriorities.join(', ')}`);
      return;
    }

    const id = generateId();
    const timestamp = now();
    const job: Job = {
      id,
      title,
      status: 'draft',
      type,
      priority,
      assets: assets ?? [],
      metadata: metadata ?? {},
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    jobs.set(id, job);
    jobHistory.push({ jobId: id, from: 'draft', to: 'draft', timestamp });

    log.info('Job created', { jobId: id, title, type, priority });
    broadcastWSEvent('job:created', job);

    respondSuccess(res, job, 201);
  });

  // PATCH /api/jobs/:id
  app.patch('/api/jobs/:id', (req: any, res: any) => {
    const job = jobs.get(req.params['id'] as string);
    if (!job) {
      respondError(res, 'Job not found', 404);
      return;
    }

    const updates = req.body as Partial<Job>;
    const { status: newStatus, ...otherUpdates } = updates;

    if (newStatus && newStatus !== job.status) {
      if (!isValidStatusTransition(job.status, newStatus)) {
        respondError(res, `Invalid status transition: ${job.status} â†’ ${newStatus}`);
        return;
      }

      jobHistory.push({ jobId: job.id, from: job.status, to: newStatus, timestamp: now() });

      if (newStatus === 'printing' || newStatus === 'cutting') {
        job.startedAt = job.startedAt ?? now();
        job.progressPercent = 0;
      }

      if (newStatus === 'completed') {
        job.completedAt = now();
        job.progressPercent = 100;
        job.cost = computeJobCost(job);
      }

      if (newStatus === 'failed') {
        job.errorMessage = updates.errorMessage ?? 'Unknown error';
      }

      if (newStatus === 'cancelled' || newStatus === 'completed' || newStatus === 'failed') {
        if (job.deviceId) {
          const device = devices.get(job.deviceId);
          if (device) {
            device.status.currentJobId = undefined;
            device.status.jobProgress = undefined;
            if (device.status.state === 'busy') {
              device.status.state = 'idle';
            }
          }
        }
      }

      job.status = newStatus;
      log.info('Job status changed', { jobId: job.id, from: jobHistory[jobHistory.length - 1]?.from, to: newStatus });
    }

    for (const key of Object.keys(otherUpdates) as (keyof Job)[]) {
      if (key === 'id' || key === 'createdAt') continue;
      (job as unknown as Record<string, unknown>)[key] = (otherUpdates as Record<string, unknown>)[key];
    }

    job.updatedAt = now();
    broadcastWSEvent('job:updated', job);

    respondSuccess(res, job);
  });

  // DELETE /api/jobs/:id
  app.delete('/api/jobs/:id', (req: any, res: any) => {
    const job = jobs.get(req.params['id'] as string);
    if (!job) {
      respondError(res, 'Job not found', 404);
      return;
    }

    if (!isTerminal(job.status)) {
      if (job.status !== 'cancelled') {
        jobHistory.push({ jobId: job.id, from: job.status, to: 'cancelled', timestamp: now() });
        job.status = 'cancelled';
        job.updatedAt = now();
        broadcastWSEvent('job:updated', job);
      }
    }

    jobs.delete(req.params['id'] as string);
    log.info('Job deleted', { jobId: req.params['id'] as string });
    respondSuccess(res, { deleted: true });
  });

  // POST /api/jobs/:id/retry
  app.post('/api/jobs/:id/retry', (req: any, res: any) => {
    const job = jobs.get(req.params['id'] as string);
    if (!job) {
      respondError(res, 'Job not found', 404);
      return;
    }

    if (job.status !== 'failed') {
      respondError(res, 'Only failed jobs can be retried');
      return;
    }

    jobHistory.push({ jobId: job.id, from: 'failed', to: 'queued', timestamp: now() });
    job.status = 'queued';
    job.progressPercent = undefined;
    job.errorMessage = undefined;
    job.startedAt = undefined;
    job.completedAt = undefined;
    job.updatedAt = now();
    job.cost = undefined;

    log.info('Job retried', { jobId: job.id });
    broadcastWSEvent('job:updated', job);
    respondSuccess(res, job);
  });

  // POST /api/jobs/bulk
  app.post('/api/jobs/bulk', (req: any, res: any) => {
    const jobDefs = req.body as Array<{ title: string; type: JobType; priority: JobPriority; metadata?: Record<string, string> }>;

    if (!Array.isArray(jobDefs) || jobDefs.length === 0) {
      respondError(res, 'Request body must be a non-empty array of job definitions');
      return;
    }

    if (jobDefs.length > 100) {
      respondError(res, 'Maximum 100 jobs per bulk request');
      return;
    }

    const created: Job[] = [];
    const timestamp = now();

    for (const def of jobDefs) {
      if (!def.title || !def.type || !def.priority) continue;

      const id = generateId();
      const job: Job = {
        id,
        title: def.title,
        status: 'draft',
        type: def.type,
        priority: def.priority,
        assets: [],
        metadata: def.metadata ?? {},
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      jobs.set(id, job);
      created.push(job);
      broadcastWSEvent('job:created', job);
    }

    log.info('Bulk jobs created', { count: created.length });
    respondSuccess(res, { created: created.length, jobs: created }, 201);
  });

  // â”€â”€ Devices â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  app.get('/api/devices', (_req: any, res: any) => {
    respondSuccess(res, Array.from(devices.values()));
  });

  app.get('/api/devices/:id', (req: any, res: any) => {
    const device = devices.get(req.params['id'] as string);
    if (!device) {
      respondError(res, 'Device not found', 404);
      return;
    }

    const recentJobs = Array.from(jobs.values())
      .filter((j) => j.deviceId === device.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 20);

    const util = deviceUtilization.get(device.id);
    respondSuccess(res, {
      ...device,
      recentJobs,
      utilization: util
        ? {
            busyMs: util.busyMs,
            idleMs: util.idleMs,
            errorMs: util.errorMs,
            busyPercent: Math.round((util.busyMs / (util.busyMs + util.idleMs + util.errorMs)) * 100),
          }
        : null,
    });
  });

  app.patch('/api/devices/:id', (req: any, res: any) => {
    const device = devices.get(req.params['id'] as string);
    if (!device) {
      respondError(res, 'Device not found', 404);
      return;
    }

    const updates = req.body as { state?: DeviceState; errorCodes?: string[] };
    if (updates.state) {
      device.status.state = updates.state;
    }
    if (updates.errorCodes !== undefined) {
      device.status.errorCodes = updates.errorCodes;
    }
    device.status.updatedAt = now();

    log.info('Device updated', { deviceId: device.id, state: device.status.state });
    broadcastWSEvent('device:status-changed', device);

    respondSuccess(res, device);
  });

  // â”€â”€ Scheduling â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  app.get('/api/schedule', (_req: any, res: any) => {
    const queue = Array.from(jobs.values())
      .filter((j) => j.status === 'queued' || j.status === 'preflight' || j.status === 'ripping')
      .sort((a, b) => {
        const priorityOrder: Record<JobPriority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
        const pDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
        if (pDiff !== 0) return pDiff;
        return a.createdAt.localeCompare(b.createdAt);
      });

    const active = Array.from(jobs.values())
      .filter((j) => j.status === 'printing' || j.status === 'cutting')
      .map((j) => ({
        ...j,
        deviceName: devices.get(j.deviceId ?? '')?.name,
      }));

    respondSuccess(res, {
      queue,
      active,
      queueDepth: queue.length,
      activeCount: active.length,
    });
  });

  app.post('/api/schedule/optimize', (_req: any, res: any) => {
    const queue = Array.from(jobs.values())
      .filter((j) => j.status === 'queued')
      .sort((a, b) => {
        const priorityOrder: Record<JobPriority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
        const pDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
        if (pDiff !== 0) return pDiff;
        return a.createdAt.localeCompare(b.createdAt);
      });

    const optimized = queue.map((job, index) => ({
      id: job.id,
      title: job.title,
      priority: job.priority,
      position: index + 1,
    }));

    log.info('Schedule optimized', { queueDepth: queue.length });
    broadcastWSEvent('schedule:updated', { optimized });

    respondSuccess(res, {
      optimized: true,
      queue: optimized,
      queueDepth: queue.length,
    });
  });

  app.patch('/api/schedule/reorder', (req: any, res: any) => {
    const { jobIds } = req.body as { jobIds?: string[] };
    if (!Array.isArray(jobIds) || jobIds.length === 0) {
      respondError(res, 'jobIds array is required');
      return;
    }

    for (const id of jobIds) {
      if (!jobs.has(id)) {
        respondError(res, `Job ${id} not found`);
        return;
      }
    }

    log.info('Queue reordered', { jobIds });
    broadcastWSEvent('schedule:updated', { reordered: jobIds });

    respondSuccess(res, { reordered: true, jobIds });
  });

  // â”€â”€ Reports â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  app.get('/api/reports/throughput', (_req: any, res: any) => {
    const nowTime = new Date();
    const hourly: { hour: string; count: number }[] = [];

    for (let h = 23; h >= 0; h--) {
      const hourDate = new Date(nowTime);
      hourDate.setHours(hourDate.getHours() - h);
      const hourPrefix = hourDate.toISOString().slice(0, 13);
      let count = 0;
      for (const job of jobs.values()) {
        if (job.completedAt?.startsWith(hourPrefix)) {
          count++;
        }
      }
      hourly.push({
        hour: hourPrefix,
        count,
      });
    }

    let totalCompleted = 0;
    let totalBusyMs = 0;
    for (const job of jobs.values()) {
      if (job.status === 'completed') totalCompleted++;
    }
    for (const util of deviceUtilization.values()) {
      totalBusyMs += util.busyMs;
    }

    const totalDeviceMs = totalBusyMs + Array.from(deviceUtilization.values()).reduce((sum, u) => sum + u.idleMs + u.errorMs, 0);
    const utilizationPct = totalDeviceMs > 0 ? Math.round((totalBusyMs / totalDeviceMs) * 100) : 0;

    respondSuccess(res, {
      jobsCompletedLast24h: totalCompleted,
      averageJobsPerHour: Math.round((totalCompleted / 24) * 10) / 10,
      deviceUtilizationPercent: utilizationPct,
      hourly,
    });
  });

  app.get('/api/reports/costs', (_req: any, res: any) => {
    let totalMaterial = 0;
    let totalInk = 0;
    let totalLabour = 0;
    let jobCount = 0;
    const byType: Record<string, { materialCents: number; inkCents: number; labourCents: number; count: number }> = {};

    for (const job of jobs.values()) {
      if (job.cost) {
        totalMaterial += job.cost.materialCostCents;
        totalInk += job.cost.inkCostCents;
        totalLabour += job.cost.labourCostCents;
        jobCount++;

        if (!byType[job.type]) {
          byType[job.type] = { materialCents: 0, inkCents: 0, labourCents: 0, count: 0 };
        }
        byType[job.type]!.materialCents += job.cost.materialCostCents;
        byType[job.type]!.inkCents += job.cost.inkCostCents;
        byType[job.type]!.labourCents += job.cost.labourCostCents;
        byType[job.type]!.count++;
      }
    }

    respondSuccess(res, {
      summary: {
        materialCents: totalMaterial,
        inkCents: totalInk,
        labourCents: totalLabour,
        totalCents: totalMaterial + totalInk + totalLabour,
        jobCount,
      },
      byType,
    });
  });

  app.get('/api/reports/efficiency', (_req: any, res: any) => {
    let totalJobs = 0;
    let completedFirstPass = 0;
    let failedJobs = 0;
    let retriedJobs = 0;

    for (const job of jobs.values()) {
      if (job.status === 'completed' || job.status === 'failed') {
        totalJobs++;
      }
      if (job.status === 'completed') {
        completedFirstPass++;
      }
      if (job.status === 'failed') {
        failedJobs++;
      }
    }

    // Count retried jobs from history
    const retryCounts = new Map<string, number>();
    for (const entry of jobHistory) {
      if (entry.from === 'failed' && entry.to === 'queued') {
        retryCounts.set(entry.jobId, (retryCounts.get(entry.jobId) ?? 0) + 1);
        retriedJobs++;
      }
    }

    const firstPassYield = totalJobs > 0 ? Math.round((completedFirstPass / totalJobs) * 10000) / 100 : 0;
    const reworkRate = totalJobs > 0 ? Math.round((retriedJobs / totalJobs) * 10000) / 100 : 0;
    const failRate = totalJobs > 0 ? Math.round((failedJobs / totalJobs) * 10000) / 100 : 0;

    respondSuccess(res, {
      firstPassYieldPercent: firstPassYield,
      reworkRatePercent: reworkRate,
      failRatePercent: failRate,
      totalCompleted: completedFirstPass,
      totalFailed: failedJobs,
      totalRetries: retriedJobs,
    });
  });

  app.get('/api/reports/summary', (_req: any, res: any) => {
    const today = new Date().toISOString().split('T')[0]!;
    let jobsToday = 0;
    let completedToday = 0;
    let failedToday = 0;
    let revenueTodayCents = 0;
    let inProgress = 0;
    let queued = 0;
    let totalRevenueCents = 0;

    for (const job of jobs.values()) {
      if (job.createdAt.startsWith(today)) jobsToday++;
      if (job.completedAt?.startsWith(today) && job.cost) {
        completedToday++;
        revenueTodayCents += job.cost.totalCostCents;
      }
      if (job.updatedAt.startsWith(today) && job.status === 'failed') failedToday++;
      if (job.cost) totalRevenueCents += job.cost.totalCostCents;
      if (['printing', 'cutting', 'ripping', 'preflight'].includes(job.status)) inProgress++;
      if (job.status === 'queued') queued++;
    }

    let busyDevices = 0;
    let totalDevices = 0;
    let totalBusyMs = 0;
    let totalMs = 0;
    for (const [id, device] of devices) {
      totalDevices++;
      if (device.status.state === 'busy') busyDevices++;
      const util = deviceUtilization.get(id);
      if (util) {
        totalBusyMs += util.busyMs;
        totalMs += util.busyMs + util.idleMs + util.errorMs;
      }
    }

    respondSuccess(res, {
      kpis: {
        jobsToday,
        completedToday,
        failedToday,
        revenueTodayCents,
        revenueTodayFormatted: `$${(revenueTodayCents / 100).toFixed(2)}`,
        totalRevenueCents,
        totalRevenueFormatted: `$${(totalRevenueCents / 100).toFixed(2)}`,
        inProgress,
        queueDepth: queued,
        deviceUtilizationPercent: totalMs > 0 ? Math.round((totalBusyMs / totalMs) * 100) : 0,
        busyDevices,
        totalDevices,
      },
      period: 'last-7-days',
      timestamp: now(),
    });
  });

  // â”€â”€ Inventory: Substrates â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  app.get('/api/inventory/substrates', (_req: any, res: any) => {
    const result = Array.from(substrates.values()).map((sub) => ({
      ...sub,
      stockLevelMeters: randomBetween(15, 300),
      reorderPointMeters: 50,
      lastRestockedAt: daysAgo(randomBetween(1, 30)),
    }));
    respondSuccess(res, result);
  });

  app.post('/api/inventory/substrates', (req: any, res: any) => {
    const body = req.body as Partial<Substrate>;
    if (!body.name || !body.type || !body.widthMm || !body.costPerSqMeterCents) {
      respondError(res, 'name, type, widthMm, and costPerSqMeterCents are required');
      return;
    }

    const id = body.id ?? generateId();
    const substrate: Substrate = {
      id,
      name: body.name,
      type: body.type,
      widthMm: body.widthMm,
      lengthMm: body.lengthMm,
      costPerSqMeterCents: body.costPerSqMeterCents,
      colorProfileId: body.colorProfileId,
      notes: body.notes,
    };

    substrates.set(id, substrate);
    log.info('Substrate added/updated', { id, name: substrate.name });
    respondSuccess(res, substrate, 201);
  });

  // â”€â”€ Inventory: Ink levels â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  app.get('/api/inventory/inks', (_req: any, res: any) => {
    const inkData: Array<{
      deviceId: string;
      deviceName: string;
      levels: InkLevel[];
      totalInkPercent: number;
    }> = [];

    for (const device of devices.values()) {
      if (device.status.inkLevels.length > 0) {
        const totalPct = device.status.inkLevels.reduce((sum, l) => sum + l.percentRemaining, 0) / device.status.inkLevels.length;
        inkData.push({
          deviceId: device.id,
          deviceName: device.name,
          levels: device.status.inkLevels,
          totalInkPercent: Math.round(totalPct * 10) / 10,
        });
      }
    }

    respondSuccess(res, inkData);
  });

  app.get('/api/inventory/alerts', (_req: any, res: any) => {
    const alerts: Array<{
      type: string;
      severity: string;
      deviceName: string;
      message: string;
      detail: string;
    }> = [];

    for (const device of devices.values()) {
      if (device.status.state === 'error') {
        alerts.push({
          type: 'device-error',
          severity: 'critical',
          deviceName: device.name,
          message: `Device in error state`,
          detail: device.status.errorCodes.join(', '),
        });
      }
      for (const ink of device.status.inkLevels) {
        if (ink.percentRemaining < 15) {
          alerts.push({
            type: 'ink-critical',
            severity: 'critical',
            deviceName: device.name,
            message: `${ink.channel} ink critically low`,
            detail: `${ink.percentRemaining}% remaining`,
          });
        } else if (ink.percentRemaining < 30) {
          alerts.push({
            type: 'ink-low',
            severity: 'warning',
            deviceName: device.name,
            message: `${ink.channel} ink running low`,
            detail: `${ink.percentRemaining}% remaining`,
          });
        }
      }
    }

    // Substrate low stock
    for (const sub of substrates.values()) {
      const stockMeters = randomBetween(15, 300);
      if (stockMeters < 50) {
        alerts.push({
          type: 'substrate-low',
          severity: 'warning',
          deviceName: 'N/A',
          message: `${sub.name} stock low`,
          detail: `${stockMeters}m remaining (reorder point: 50m)`,
        });
      }
    }

    respondSuccess(res, alerts);
  });

  // â”€â”€ Production flow visualization â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  app.get('/api/production-flow', (_req: any, res: any) => {
    const nowTime = new Date();
    const timeSeries: Array<{
      timestamp: string;
      printing: number;
      cutting: number;
      ripping: number;
      preflight: number;
      queued: number;
    }> = [];

    for (let i = 23; i >= 0; i--) {
      const pointDate = new Date(nowTime);
      pointDate.setHours(pointDate.getHours() - i);
      const prefix = pointDate.toISOString().slice(0, 13);

      timeSeries.push({
        timestamp: prefix,
        printing: randomBetween(0, 5),
        cutting: randomBetween(0, 3),
        ripping: randomBetween(0, 4),
        preflight: randomBetween(0, 3),
        queued: randomBetween(2, 15),
      });
    }

    respondSuccess(res, {
      timeSeries,
      currentPipeline: {
        draft: Array.from(jobs.values()).filter((j) => j.status === 'draft').length,
        queued: Array.from(jobs.values()).filter((j) => j.status === 'queued').length,
        preflight: Array.from(jobs.values()).filter((j) => j.status === 'preflight').length,
        ripping: Array.from(jobs.values()).filter((j) => j.status === 'ripping').length,
        printing: Array.from(jobs.values()).filter((j) => j.status === 'printing').length,
        cutting: Array.from(jobs.values()).filter((j) => j.status === 'cutting').length,
        completed: Array.from(jobs.values()).filter((j) => j.status === 'completed').length,
        failed: Array.from(jobs.values()).filter((j) => j.status === 'failed').length,
        cancelled: Array.from(jobs.values()).filter((j) => j.status === 'cancelled').length,
      },
    });
  });

  // â”€â”€ Job history â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  app.get('/api/jobs/:id/history', (req: any, res: any) => {
    const jobId = req.params['id'] as string;
    if (!jobs.has(jobId)) {
      respondError(res, 'Job not found', 404);
      return;
    }
    const history = jobHistory.filter((h) => h.jobId === jobId);
    respondSuccess(res, history);
  });

  // â”€â”€ 404 catch-all â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  app.use((_req: any, res: any) => {
    respondError(res, 'Not found', 404);
  });

  // â”€â”€ Error handler â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  app.use((err: Error, _req: any, res: any, _next: NextFunction) => {
    log.error('Unhandled request error', err);
    respondError(res, 'Internal server error', 500);
  });

  return app;
}

// â”€â”€ Main entry point â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

async function main(): Promise<void> {
  log.info('Initializing Titan Production Manager');

  seedData();

  const app = createApp();
  const server: HttpServer = createServer(app);

  // â”€â”€ WebSocket server â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket) => {
    wsClients.add(ws);
    log.info('WebSocket client connected', { total: wsClients.size });

    ws.send(JSON.stringify({
      event: 'connected',
      data: { message: 'Connected to Production Manager', timestamp: now() },
    }));

    ws.on('message', (raw: Buffer) => {
      try {
        const msg = JSON.parse(raw.toString()) as { action?: string; topic?: string };
        if (msg.action === 'subscribe' && msg.topic) {
          log.debug('WS client subscribed', { topic: msg.topic });
        }
        if (msg.action === 'unsubscribe' && msg.topic) {
          log.debug('WS client unsubscribed', { topic: msg.topic });
        }
      } catch {
        // Malformed message â€” ignore
      }
    });

    ws.on('close', () => {
      wsClients.delete(ws);
      log.info('WebSocket client disconnected', { total: wsClients.size });
    });

    ws.on('error', (err: Error) => {
      log.error('WebSocket error', err);
      wsClients.delete(ws);
    });
  });

  // â”€â”€ Start server â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  server.listen(PORT, () => {
    log.info('Production Manager listening', {
      port: PORT,
      jobsCount: jobs.size,
      devicesCount: devices.size,
    });
  });

  // â”€â”€ Graceful shutdown â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  const shutdown = (): void => {
    log.info('Shutting down Production Manager');

    for (const client of wsClients) {
      client.close(1001, 'Server shutting down');
    }
    wsClients.clear();

    wss.close(() => {
      log.info('WebSocket server closed');
    });

    server.close(() => {
      log.info('Production Manager stopped');
      process.exit(0);
    });

    setTimeout(() => {
      log.warn('Forced shutdown after timeout');
      process.exit(1);
    }, 5_000);
  };

  process.on('uncaughtException', (err) => {
    console.error('[FATAL] Uncaught exception in production-manager:', err);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[FATAL] Unhandled rejection in production-manager:', reason);
    process.exit(1);
  });

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((e: unknown) => {
  log.fatal('Production Manager failed to start', e instanceof Error ? e : new Error(String(e)));
  process.exit(1);
});

