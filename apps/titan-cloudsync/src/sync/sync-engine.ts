import type { Job, Device } from '@titan/common';

export interface SyncItem {
  id: string;
  updatedAt: string;
}

export interface SyncDelta<T extends SyncItem> {
  created: T[];
  updated: T[];
  deleted: string[];
}

export interface SyncResult {
  jobs: SyncDelta<Job>;
  devices: SyncDelta<Device>;
  timestamp: string;
}

export class SyncEngine {
  syncJobs(localJobs: Job[], remoteJobs: Job[]): SyncDelta<Job> {
    return this.computeDelta(localJobs, remoteJobs);
  }

  syncDevices(localDevices: Device[], remoteDevices: Device[]): SyncDelta<Device> {
    return this.computeDelta(localDevices, remoteDevices);
  }

  applyDelta(delta: SyncDelta<Job>, store: Map<string, Job>): void {
    for (const item of delta.created) {
      store.set(item.id, item);
    }
    for (const item of delta.updated) {
      const existing = store.get(item.id);
      if (!existing || new Date(item.updatedAt) >= new Date(existing.updatedAt)) {
        store.set(item.id, item);
      }
    }
    for (const id of delta.deleted) {
      store.delete(id);
    }
  }

  private computeDelta<T extends SyncItem>(local: T[], remote: T[]): SyncDelta<T> {
    const localMap = new Map(local.map(item => [item.id, item]));
    const remoteMap = new Map(remote.map(item => [item.id, item]));

    const created: T[] = [];
    const updated: T[] = [];
    const deleted: string[] = [];

    for (const [id, remoteItem] of remoteMap) {
      const localItem = localMap.get(id);
      if (!localItem) {
        created.push(remoteItem);
      } else if (new Date(remoteItem.updatedAt) > new Date(localItem.updatedAt)) {
        updated.push(remoteItem);
      }
    }

    for (const [id] of localMap) {
      if (!remoteMap.has(id)) {
        deleted.push(id);
      }
    }

    return { created, updated, deleted };
  }
}
