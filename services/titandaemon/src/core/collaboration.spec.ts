import { LamportClock, LWWShapeSet, CollaborationSession } from './collaboration';

describe('LamportClock', () => {
  it('should increment on each tick', () => {
    const clock = new LamportClock();
    expect(clock.tick()).toBe(1);
    expect(clock.tick()).toBe(2);
    expect(clock.value()).toBe(2);
  });

  it('should merge with remote and produce larger value', () => {
    const clock = new LamportClock();
    clock.tick(); // local = 1
    const merged = clock.merge(10); // remote = 10, result = max(1,10)+1 = 11
    expect(merged).toBe(11);
    expect(clock.value()).toBe(11);
  });
});

describe('LWWShapeSet', () => {
  it('should upsert and retrieve a shape', () => {
    const set = new LWWShapeSet('peer-A');
    set.upsert({ id: 'shape-1', x: 10, y: 20, width: 100, height: 50, rotation: 0, fill: '#ff0000' });
    const shapes = set.getShapes();
    expect(shapes).toHaveLength(1);
    expect(shapes[0]!.x).toBe(10);
    expect(shapes[0]!.author).toBe('peer-A');
  });

  it('should apply LWW semantics - higher ts wins', () => {
    const set = new LWWShapeSet('peer-A');
    // Local write
    set.upsert({ id: 'shape-1', x: 10, y: 10, width: 50, height: 50, rotation: 0, fill: '#aaa' });

    // Remote write with higher timestamp wins
    const remoteWin = {
      id: 'shape-1', x: 99, y: 99, width: 50, height: 50,
      rotation: 0, fill: '#bbb', ts: 1000, author: 'peer-B', deleted: false
    };
    const changed = set.merge(remoteWin);

    expect(changed).toBe(true);
    expect(set.getShapes()[0]!.x).toBe(99);
    expect(set.getShapes()[0]!.author).toBe('peer-B');
  });

  it('should NOT overwrite with older remote ts', () => {
    const set = new LWWShapeSet('peer-A');
    const local = set.upsert({ id: 'shape-1', x: 50, y: 50, width: 50, height: 50, rotation: 0, fill: '#aaa' });

    const remoteOld = {
      id: 'shape-1', x: 0, y: 0, width: 50, height: 50,
      rotation: 0, fill: '#old', ts: 0, author: 'peer-B', deleted: false
    };
    const changed = set.merge(remoteOld);

    expect(changed).toBe(false);
    expect(set.getShapes()[0]!.x).toBe(local.x); // local wins
  });

  it('should soft-delete shapes', () => {
    const set = new LWWShapeSet('peer-A');
    set.upsert({ id: 'shape-1', x: 10, y: 10, width: 100, height: 50, rotation: 0, fill: '#fff' });
    set.delete('shape-1');
    expect(set.getShapes()).toHaveLength(0);
    expect(set.getFullState()).toHaveLength(1); // tombstone survives
    expect(set.getFullState()[0]!.deleted).toBe(true);
  });
});

describe('CollaborationSession', () => {
  it('should notify subscribers on local update', () => {
    const session = new CollaborationSession('peer-A');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updates: any[] = [];
    session.onUpdate(shapes => updates.push(shapes));
    session.localUpdate({ id: 'shape-1', x: 5, y: 5, width: 100, height: 100, rotation: 0, fill: '#000' });
    expect(updates).toHaveLength(1);
    expect(updates[0]![0]!.id).toBe('shape-1');
  });

  it('should merge remote state correctly in a two-peer scenario', () => {
    const sessionA = new CollaborationSession('peer-A');
    const sessionB = new CollaborationSession('peer-B');

    // A creates a shape
    const stateA = sessionA.localUpdate({ id: 'shape-1', x: 10, y: 10, width: 50, height: 50, rotation: 0, fill: '#aaa' });

    // B receives A's state
    sessionB.receiveRemote(stateA);

    // B modifies the shape
    const stateB = sessionB.localUpdate({ id: 'shape-1', x: 99, y: 99, width: 50, height: 50, rotation: 0, fill: '#bbb' });

    // A receives B's modification — B's ts is higher, so B wins
    sessionA.receiveRemote(stateB);

    expect(sessionA.getShapes()[0]!.x).toBe(99);
    expect(sessionA.getShapes()[0]!.author).toBe('peer-B');
  });

  it('should converge state deterministically across 50 concurrent high-frequency peers', () => {
    const PEER_COUNT = 50;
    const MUTATIONS_PER_PEER = 20;
    const peers: CollaborationSession[] = [];
    
    // Create 50 peers
    for (let i = 0; i < PEER_COUNT; i++) {
      peers.push(new CollaborationSession(`peer-${i.toString().padStart(2, '0')}`));
    }

    // A central "network" to collect and broadcast states
    const networkBuffer: import('./collaboration').ShapeState[] = [];

    // Phase 1: All peers randomly mutate a shared set of 10 shape IDs
    for (let i = 0; i < PEER_COUNT; i++) {
      for (let m = 0; m < MUTATIONS_PER_PEER; m++) {
        const shapeId = `shape-${m % 10}`;
        const state = peers[i]!.localUpdate({
          id: shapeId,
          x: Math.random() * 1000,
          y: Math.random() * 1000,
          width: 50,
          height: 50,
          rotation: 0,
          fill: '#xxx'
        });
        networkBuffer.push(state);
      }
    }

    // Phase 2: "Network" broadcasts all collected updates to all peers
    // To simulate network chaos, shuffle the buffer first
    networkBuffer.sort(() => Math.random() - 0.5);

    for (const update of networkBuffer) {
      for (let i = 0; i < PEER_COUNT; i++) {
        peers[i]!.receiveRemote(update);
      }
    }

    // Phase 3: Assert convergence. All peers MUST have the exact same LWW state.
    const finalState = peers[0]!.getShapes();
    expect(finalState).toHaveLength(10); // Since we used shape-0 to shape-9

    for (let i = 1; i < PEER_COUNT; i++) {
      const peerState = peers[i]!.getShapes();
      expect(peerState).toHaveLength(10);
      
      // Deep compare memory structures
      for (let s = 0; s < 10; s++) {
        expect(peerState[s]!.id).toBe(finalState[s]!.id);
        expect(peerState[s]!.ts).toBe(finalState[s]!.ts);
        expect(peerState[s]!.author).toBe(finalState[s]!.author);
        expect(peerState[s]!.x).toBe(finalState[s]!.x);
        expect(peerState[s]!.y).toBe(finalState[s]!.y);
      }
    }
  });
});
