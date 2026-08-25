/**
 * Titan CRDT Collaboration Engine
 *
 * Provides Conflict-free Replicated Data Types (CRDTs) for multi-user
 * vector canvas synchronization. Allows designers and operators to
 * collaborate simultaneously without file locks or manual merge conflicts.
 *
 * Architecture: Uses a LWW-Element-Set (Last-Write-Wins Element Set) CRDT
 * for shape state, and a Grow-Only Vector Clock for causality tracking.
 * In production this connects over the existing gRPC/WebSocket infrastructure.
 */

export type ShapeId = string;
export type PeerId = string;
export type Timestamp = number; // Lamport clock value

export interface ShapeState {
  id: ShapeId;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  fill: string;
  /** Lamport timestamp of the last write */
  ts: Timestamp;
  /** Which peer last modified this shape */
  author: PeerId;
  /** Soft-delete flag */
  deleted: boolean;
}

/**
 * A Lamport clock for tracking causal ordering across peers.
 * Each peer increments its clock on every local event and merges
 * the maximum clock value received from remote peers.
 */
export class LamportClock {
  private counter: Timestamp = 0;

  tick(): Timestamp {
    return ++this.counter;
  }

  merge(remote: Timestamp): Timestamp {
    this.counter = Math.max(this.counter, remote) + 1;
    return this.counter;
  }

  value(): Timestamp {
    return this.counter;
  }
}

/**
 * LWW-Element-Set CRDT for vector canvas shapes.
 * Rules:
 *  - On concurrent writes, the higher Lamport timestamp wins.
 *  - On tie, the alphabetically greater peer ID wins (deterministic).
 *  - Deletes are tombstones (soft-delete), never hard removes.
 */
export class LWWShapeSet {
  private shapes = new Map<ShapeId, ShapeState>();
  private clock: LamportClock;
  readonly peerId: PeerId;

  constructor(peerId: PeerId) {
    this.peerId = peerId;
    this.clock = new LamportClock();
  }

  /** Add or update a shape from the local peer */
  upsert(shape: Omit<ShapeState, 'ts' | 'author' | 'deleted'>): ShapeState {
    const ts = this.clock.tick();
    const state: ShapeState = { ...shape, ts, author: this.peerId, deleted: false };
    this.shapes.set(shape.id, state);
    return state;
  }

  /** Soft-delete a shape */
  delete(id: ShapeId): ShapeState | undefined {
    const existing = this.shapes.get(id);
    if (!existing) return undefined;
    const ts = this.clock.tick();
    const tombstone: ShapeState = { ...existing, ts, author: this.peerId, deleted: true };
    this.shapes.set(id, tombstone);
    return tombstone;
  }

  /**
   * Merge a remote ShapeState into this set (LWW semantics).
   * Returns true if the local state was updated.
   */
  merge(remote: ShapeState): boolean {
    this.clock.merge(remote.ts);
    const local = this.shapes.get(remote.id);

    if (!local) {
      this.shapes.set(remote.id, remote);
      return true;
    }

    // LWW: higher timestamp wins; on tie, higher peerId wins
    const remoteWins =
      remote.ts > local.ts ||
      (remote.ts === local.ts && remote.author > local.author);

    if (remoteWins) {
      this.shapes.set(remote.id, remote);
      return true;
    }
    return false;
  }

  /** Merge a full snapshot from another peer */
  mergeAll(remoteStates: ShapeState[]): void {
    for (const state of remoteStates) {
      this.merge(state);
    }
  }

  /** Get all live (non-deleted) shapes */
  getShapes(): ShapeState[] {
    return Array.from(this.shapes.values()).filter(s => !s.deleted);
  }

  /** Get full state including tombstones (for synchronization) */
  getFullState(): ShapeState[] {
    return Array.from(this.shapes.values());
  }
}

/**
 * CollaborationSession manages the lifecycle of a multi-peer session.
 * In production, this bridges to the gRPC bidirectional stream in titandaemon.
 */
export class CollaborationSession {
  private canvas: LWWShapeSet;
  private onUpdateCallbacks: Array<(shapes: ShapeState[]) => void> = [];

  constructor(peerId: PeerId) {
    this.canvas = new LWWShapeSet(peerId);
  }

  get peerId(): PeerId {
    return this.canvas.peerId;
  }

  onUpdate(cb: (shapes: ShapeState[]) => void): void {
    this.onUpdateCallbacks.push(cb);
  }

  private notify(): void {
    const shapes = this.canvas.getShapes();
    for (const cb of this.onUpdateCallbacks) {
      cb(shapes);
    }
  }

  /** Called when the local user modifies a shape */
  localUpdate(shape: Omit<ShapeState, 'ts' | 'author' | 'deleted'>): ShapeState {
    const updated = this.canvas.upsert(shape);
    this.notify();
    return updated;
  }

  /** Called when a remote peer state is received over the network */
  receiveRemote(state: ShapeState): void {
    const changed = this.canvas.merge(state);
    if (changed) {
      this.notify();
    }
  }

  /** Receive a full snapshot from a new peer joining the session */
  receiveSnapshot(states: ShapeState[]): void {
    this.canvas.mergeAll(states);
    this.notify();
  }

  /** Return the full state to send to a peer that just joined */
  getSnapshot(): ShapeState[] {
    return this.canvas.getFullState();
  }

  getShapes(): ShapeState[] {
    return this.canvas.getShapes();
  }
}
