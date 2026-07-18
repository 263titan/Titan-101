export interface ConflictPair<T> {
  local: T;
  remote: T;
}

export interface SyncItem {
  id: string;
  updatedAt: string;
}

export class ConflictResolver {
  resolve<T extends SyncItem>(local: T, remote: T): T {
    return new Date(remote.updatedAt) >= new Date(local.updatedAt) ? remote : local;
  }

  resolveBatch<T extends SyncItem>(pairs: ConflictPair<T>[]): T[] {
    return pairs.map(pair => this.resolve(pair.local, pair.remote));
  }
}
