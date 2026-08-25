import { HardwareBufferManager, TcpIOController } from './io-engine';
import * as net from 'net';

jest.mock('net');

describe('HardwareBufferManager', () => {
  it('should pause when buffer hits 90%', () => {
    const manager = new HardwareBufferManager({
      maxCapacityBytes: 1000,
      highWaterMarkRatio: 0.9,
      lowWaterMarkRatio: 0.5
    });
    const pauseSpy = jest.fn();
    manager.on('pause', pauseSpy);

    expect(manager.canSend()).toBe(true);

    manager.registerSentChunk(800);
    expect(manager.canSend()).toBe(true);
    expect(pauseSpy).not.toHaveBeenCalled();

    manager.registerSentChunk(150); // 950 total, hits 90% (900)
    expect(manager.canSend()).toBe(false);
    expect(pauseSpy).toHaveBeenCalled();
  });

  it('should resume when buffer drains below 50%', () => {
    const manager = new HardwareBufferManager({
      maxCapacityBytes: 1000,
      highWaterMarkRatio: 0.9,
      lowWaterMarkRatio: 0.5
    });
    const resumeSpy = jest.fn();
    manager.on('drain', resumeSpy);

    manager.registerSentChunk(950);
    expect(manager.canSend()).toBe(false);

    manager.registerAckDrained(400); // 550 total
    expect(manager.canSend()).toBe(false);
    expect(resumeSpy).not.toHaveBeenCalled();

    manager.registerAckDrained(100); // 450 total (below 500)
    expect(manager.canSend()).toBe(true);
    expect(resumeSpy).toHaveBeenCalled();
  });
});
