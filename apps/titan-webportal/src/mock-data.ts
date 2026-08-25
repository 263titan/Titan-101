import type { Job, JobStatus, JobType, JobPriority, JobCost, Device, DeviceState, InkLevel } from '@titan/common';
import { generateId, now } from '@titan/common';

const JOB_TITLES = [
  'Banner Stand â€” Trade Show',
  'Vehicle Wrap â€” Ford Transit',
  'Window Decals â€” Retail Store',
  'Backlit Film â€” Mall Kiosk',
  'Vinyl Lettering â€” Office Lobby',
  'Poster Set â€” Conference Room',
  'Floor Graphics â€” Exhibition',
  'Sign Board â€” Parking Lot',
  'Mesh Banner â€” Scaffolding',
  'Canvas Print â€” Art Gallery',
  'Sticker Sheet â€” Product Launch',
  'Directional Signs â€” Campus',
  'Menu Board â€” Restaurant',
  'Safety Signage â€” Warehouse',
  'Event Teardrop Flags',
  'Roll-Up Banner â€” Reception',
  'Wall Mural â€” Conference Centre',
  'Fleet Graphics â€” Service Van',
  'Lanyard Prints â€” Corporate Event',
  'Pop-Up Display â€” Trade Fair',
  'Clear Label Run â€” Beverage Co.',
  'Heat Transfer â€” Apparel Batch',
  'Rigid Board â€” Point of Sale',
  'Perforated Window â€” Storefront',
  'Polypropylene Tags â€” Retail',
];

const JOB_STATUSES: JobStatus[] = [
  'draft', 'queued', 'preflight', 'ripping', 'printing', 'cutting', 'completed', 'failed', 'cancelled',
];

const JOB_TYPES: JobType[] = ['print', 'cut', 'print-and-cut'];
const JOB_PRIORITIES: JobPriority[] = ['low', 'normal', 'high', 'urgent'];

const DEVICE_DEFINITIONS: { name: string; vendor: string; model: string; type: Device['type'] }[] = [
  { name: 'Roland TrueVIS VG3-640', vendor: 'Roland DG', model: 'VG3-640', type: 'print-and-cut' },
  { name: 'Mimaki JV300-160', vendor: 'Mimaki', model: 'JV300-160', type: 'printer' },
  { name: 'HP Latex R2000', vendor: 'HP', model: 'Latex R2000', type: 'printer' },
  { name: 'Graphtec CE7000', vendor: 'Graphtec', model: 'CE7000', type: 'cutter' },
  { name: 'Roland GR', vendor: 'Roland DG', model: 'GR', type: 'cutter' },
  { name: 'Epson SureColor S80600', vendor: 'Epson', model: 'SureColor S80600', type: 'printer' },
  { name: 'Mimaki UJF-6042MkII', vendor: 'Mimaki', model: 'UJF-6042MkII', type: 'printer' },
  { name: 'Canon Arizona 1260 GT', vendor: 'Canon', model: 'Arizona 1260 GT', type: 'printer' },
  { name: 'X-Rite i1Pro 3', vendor: 'X-Rite', model: 'i1Pro 3', type: 'spectrophotometer' },
  { name: 'Kongsberg X20 Elite', vendor: 'Esko', model: 'X20 Elite', type: 'cutter' },
];

const INK_CHANNELS = [
  { channel: 'Cyan', color: '#00BCD4' },
  { channel: 'Magenta', color: '#E91E63' },
  { channel: 'Yellow', color: '#FFEB3B' },
  { channel: 'Black', color: '#212121' },
  { channel: 'Light Cyan', color: '#80DEEA' },
  { channel: 'Light Magenta', color: '#F48FB1' },
  { channel: 'White', color: '#FAFAFA' },
];

const STATES_WEIGHTED: DeviceState[] = [
  'idle', 'idle', 'idle', 'busy', 'busy', 'busy', 'busy', 'error', 'offline',
];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function randomBetween(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pastDate(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(d.getHours() - randomBetween(0, 23));
  d.setMinutes(randomBetween(0, 59));
  return d.toISOString();
}

function generateCost(): JobCost {
  const materialCostCents = randomBetween(500, 25000);
  const inkCostCents = randomBetween(200, 8000);
  const labourCostCents = randomBetween(1000, 15000);
  return {
    materialCostCents,
    inkCostCents,
    labourCostCents,
    totalCostCents: materialCostCents + inkCostCents + labourCostCents,
    currency: 'USD',
  };
}

function generateInkLevels(): InkLevel[] {
  const count = randomBetween(4, 6);
  const channels = INK_CHANNELS.slice(0, count);
  return channels.map((ch) => ({
    ...ch,
    percentRemaining: randomBetween(5, 100),
  }));
}

export function generateMockJobs(count: number): Job[] {
  const jobs: Job[] = [];
  const nowTs = Date.now();

  for (let i = 0; i < count; i++) {
    const status = pick(JOB_STATUSES);
    const type = pick(JOB_TYPES);
    const priority = pick(JOB_PRIORITIES);
    const createdAt = new Date(nowTs - randomBetween(0, 30) * 86400000).toISOString();
    const updatedAt = new Date(Math.max(new Date(createdAt).getTime(), nowTs - randomBetween(0, 7) * 86400000)).toISOString();

    const isTerminal = status === 'completed' || status === 'failed' || status === 'cancelled';
    const isActive = status === 'printing' || status === 'cutting' || status === 'ripping';

    const job: Job = {
      id: generateId(),
      title: pick(JOB_TITLES),
      status,
      type,
      deviceId: isActive || isTerminal ? `device-${randomBetween(1, 5)}` : undefined,
      priority,
      assets: [
        {
          id: generateId(),
          jobId: generateId(),
          filename: `job-${i + 1}-artwork.pdf`,
          filePath: `/data/jobs/job-${i + 1}-artwork.pdf`,
          contentType: 'application/pdf',
          sizeBytes: randomBetween(500000, 50000000),
          checksum: generateId(),
        },
      ],
      metadata: {
        substrate: pick(['Vinyl', 'Canvas', 'Polyester', 'Polypropylene', 'Backlit Film', 'Corrugated Board']),
        widthMm: String(pick([610, 914, 1270, 1524, 1829])),
        layers: String(randomBetween(1, 3)),
      },
      cost: isTerminal ? generateCost() : undefined,
      progressPercent: isActive ? randomBetween(10, 95) : isTerminal ? 100 : 0,
      errorMessage: status === 'failed' ? pick(['Head strike detected', 'Media jam in feed path', 'Ink supply low â€” CMY', 'RIP timeout exceeded']) : undefined,
      createdAt,
      updatedAt,
      startedAt: isActive || isTerminal ? new Date(new Date(createdAt).getTime() + randomBetween(1, 120) * 60000).toISOString() : undefined,
      completedAt: isTerminal ? updatedAt : undefined,
    };

    jobs.push(job);
  }

  return jobs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function generateMockDevices(count: number): Device[] {
  const defs = DEVICE_DEFINITIONS.slice(0, count);
  const nowTs = now();

  return defs.map((def, i) => {
    const state = pick(STATES_WEIGHTED);
    const inkLevels = generateInkLevels();
    const maxInk = def.type === 'printer' || def.type === 'print-and-cut';

    return {
      id: `device-${i + 1}`,
      name: def.name,
      vendor: def.vendor,
      model: def.model,
      type: def.type,
      protocol: pick(['usb', 'ethernet', 'wifi'] as const),
      address: `192.168.1.${randomBetween(10, 250)}`,
      driverVersion: `${randomBetween(2, 5)}.${randomBetween(0, 9)}.${randomBetween(0, 20)}`,
      status: {
        state,
        inkLevels: maxInk ? inkLevels : [],
        currentJobId: state === 'busy' ? generateId() : undefined,
        jobProgress: state === 'busy' ? randomBetween(5, 90) : undefined,
        errorCodes: state === 'error' ? [pick(['E001', 'E012', 'E034', 'E077'])] : [],
        headTemperatureCelsius: state === 'busy' || state === 'idle' ? randomBetween(28, 42) : undefined,
        updatedAt: nowTs,
      },
      capabilities: {
        maxWidthMm: pick([610, 914, 1270, 1524, 1829, 2600]),
        colorChannels: maxInk ? ['C', 'M', 'Y', 'K', 'Lc', 'Lm'] : [],
        maxDpi: pick([600, 1200, 2400]),
        supportsCut: def.type === 'cutter' || def.type === 'print-and-cut',
        supportsPrint: def.type === 'printer' || def.type === 'print-and-cut',
      },
      createdAt: pastDate(randomBetween(30, 365)),
      updatedAt: nowTs,
    };
  });
}

export interface DashboardSummary {
  totalJobs: number;
  activeJobs: number;
  completedToday: number;
  devicesOnline: number;
  totalDevices: number;
  totalRevenueCents: number;
  avgJobTimeMinutes: number;
  completionRate: number;
  totalInkCostCents: number;
}

export function generateDashboardSummary(jobs: Job[], devices: Device[]): DashboardSummary {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayMs = todayStart.getTime();

  const totalJobs = jobs.length;
  const activeJobs = jobs.filter((j) => ['printing', 'cutting', 'ripping', 'preflight'].includes(j.status)).length;
  const completedToday = jobs.filter(
    (j) => j.status === 'completed' && j.completedAt && new Date(j.completedAt).getTime() >= todayMs,
  ).length;

  const devicesOnline = devices.filter((d) => d.status.state !== 'offline').length;
  const totalDevices = devices.length;

  const completedJobs = jobs.filter((j) => j.status === 'completed' && j.cost);
  const totalRevenueCents = completedJobs.reduce((sum, j) => sum + (j.cost?.totalCostCents ?? 0), 0);
  const totalInkCostCents = completedJobs.reduce((sum, j) => sum + (j.cost?.inkCostCents ?? 0), 0);

  const jobsWithTime = completedJobs.filter((j) => j.startedAt && j.completedAt);
  const avgJobTimeMinutes =
    jobsWithTime.length > 0
      ? jobsWithTime.reduce((sum, j) => {
          const ms = new Date(j.completedAt!).getTime() - new Date(j.startedAt!).getTime();
          return sum + ms / 60000;
        }, 0) / jobsWithTime.length
      : 0;

  const terminatedJobs = jobs.filter((j) => ['completed', 'failed', 'cancelled'].includes(j.status));
  const completedCount = jobs.filter((j) => j.status === 'completed').length;
  const completionRate = terminatedJobs.length > 0 ? completedCount / terminatedJobs.length : 0;

  return {
    totalJobs,
    activeJobs,
    completedToday,
    devicesOnline,
    totalDevices,
    totalRevenueCents,
    avgJobTimeMinutes: Math.round(avgJobTimeMinutes * 10) / 10,
    completionRate: Math.round(completionRate * 1000) / 10,
    totalInkCostCents,
  };
}

