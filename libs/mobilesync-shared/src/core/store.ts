import type { Job, Device, JobStatus } from '@titan/common';
import { createLogger } from '@titan/common';
import { create } from 'zustand';
import { TitanApiClient } from './api-client.js';

const log = createLogger('mobilesync:store');

interface JobFilters {
  status?: string;
  site?: string;
}

export interface MobileSyncState {
  jobs: Job[];
  devices: Device[];
  selectedJob: Job | null;
  selectedDevice: Device | null;
  loading: boolean;
  error: string | null;
  siteFilter: string | null;
  statusFilter: JobStatus | 'all';
  apiClient: TitanApiClient | null;

  initApiClient: (baseUrl: string, authToken: string) => void;
  loadJobs: (filters?: JobFilters) => Promise<void>;
  loadDevices: () => Promise<void>;
  selectJob: (job: Job | null) => void;
  selectDevice: (device: Device | null) => void;
  rerouteJob: (jobId: string, deviceId: string) => Promise<void>;
  approveJob: (jobId: string) => Promise<void>;
  rejectJob: (jobId: string) => Promise<void>;
  setSiteFilter: (site: string | null) => void;
  setStatusFilter: (status: JobStatus | 'all') => void;
  clearError: () => void;
  filteredJobs: () => Job[];
}

export const useMobileSyncStore = create<MobileSyncState>((set, get) => ({
  jobs: [],
  devices: [],
  selectedJob: null,
  selectedDevice: null,
  loading: false,
  error: null,
  siteFilter: null,
  statusFilter: 'all',
  apiClient: null,

  initApiClient: (baseUrl: string, authToken: string) => {
    set({ apiClient: new TitanApiClient({ baseUrl, authToken }) });
  },

  loadJobs: async (filters?: JobFilters) => {
    const { apiClient } = get();
    if (!apiClient) {
      log.error('API client not initialized');
      return;
    }
    set({ loading: true, error: null });
    try {
      const response = await apiClient.getJobs(filters);
      set({ jobs: response.items, loading: false });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load jobs';
      log.error('loadJobs failed', err instanceof Error ? err : undefined);
      set({ error: message, loading: false });
    }
  },

  loadDevices: async () => {
    const { apiClient } = get();
    if (!apiClient) {
      log.error('API client not initialized');
      return;
    }
    set({ loading: true, error: null });
    try {
      const devices = await apiClient.getDevices();
      set({ devices, loading: false });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load devices';
      log.error('loadDevices failed', err instanceof Error ? err : undefined);
      set({ error: message, loading: false });
    }
  },

  selectJob: (job) => set({ selectedJob: job }),

  selectDevice: (device) => set({ selectedDevice: device }),

  rerouteJob: async (jobId: string, deviceId: string) => {
    const { apiClient, jobs } = get();
    if (!apiClient) return;
    set({ loading: true, error: null });
    try {
      const updated = await apiClient.rerouteJob(jobId, deviceId);
      set({
        jobs: jobs.map((j) => (j.id === jobId ? updated : j)),
        selectedJob: updated,
        loading: false,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to reroute job';
      log.error('rerouteJob failed', err instanceof Error ? err : undefined);
      set({ error: message, loading: false });
    }
  },

  approveJob: async (jobId: string) => {
    const { apiClient, jobs } = get();
    if (!apiClient) return;
    set({ loading: true, error: null });
    try {
      const updated = await apiClient.approveJob(jobId);
      set({
        jobs: jobs.map((j) => (j.id === jobId ? updated : j)),
        selectedJob: updated,
        loading: false,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to approve job';
      log.error('approveJob failed', err instanceof Error ? err : undefined);
      set({ error: message, loading: false });
    }
  },

  rejectJob: async (jobId: string) => {
    const { apiClient, jobs } = get();
    if (!apiClient) return;
    set({ loading: true, error: null });
    try {
      const updated = await apiClient.rejectJob(jobId);
      set({
        jobs: jobs.map((j) => (j.id === jobId ? updated : j)),
        selectedJob: updated,
        loading: false,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to reject job';
      log.error('rejectJob failed', err instanceof Error ? err : undefined);
      set({ error: message, loading: false });
    }
  },

  setSiteFilter: (site) => set({ siteFilter: site }),

  setStatusFilter: (status) => set({ statusFilter: status }),

  clearError: () => set({ error: null }),

  filteredJobs: () => {
    const { jobs, siteFilter, statusFilter } = get();
    let result = jobs;
    if (siteFilter != null) {
      result = result.filter((j) => j.metadata['site'] === siteFilter);
    }
    if (statusFilter !== 'all') {
      result = result.filter((j) => j.status === statusFilter);
    }
    return result;
  },
}));
