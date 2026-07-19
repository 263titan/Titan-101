import * as grpc from '@grpc/grpc-js';
import { EventEmitter } from 'events';
import { createLogger } from '@titan/common';

const log = createLogger('fluid-cost-sync');

export interface FluidCostEvent {
  jobId: string;
  channelName: string;
  consumedPicoliters: number;
  consumedMillilitres: number;
  costPerLitre: number;
  totalCost: number;
  timestamp: string;
  cumulativeTotalCost: number;
}

export interface FluidCostSnapshot {
  jobId: string;
  timestamp: string;
  channels: Array<{
    channelName: string;
    totalPicoliters: number;
    totalMillilitres: number;
    totalCost: number;
  }>;
  cumulativeTotalCost: number;
  estimatedRemainingCost: number;
}

export class FluidCostSyncServer extends EventEmitter {
  private channel: grpc.ServerDuplexStream<unknown, unknown> | null = null;
  private snapshots: FluidCostSnapshot[] = [];
  private cumulativeTotal = 0;
  private channelAccumulators: Map<string, { pico: number; milli: number; cost: number }> = new Map();

  createServiceDefinition(): grpc.ServiceDefinition {
    const mkMethod = (
      path: string,
      clientStreaming: boolean,
      serverStreaming: boolean,
    ): grpc.MethodDefinition<unknown, unknown> => ({
      path,
      requestStream: clientStreaming,
      responseStream: serverStreaming,
      requestSerialize: (r: unknown) => Buffer.from(JSON.stringify(r)),
      requestDeserialize: (b: Buffer) => JSON.parse(b.toString()) as unknown,
      responseSerialize: (r: unknown) => Buffer.from(JSON.stringify(r)),
      responseDeserialize: (b: Buffer) => JSON.parse(b.toString()) as unknown,
    });

    return {
      StreamFluidCosts: mkMethod(
        '/titan.flow.v1.FluidCostSync/StreamFluidCosts',
        true,
        true,
      ),
      GetFluidCostSnapshot: mkMethod(
        '/titan.flow.v1.FluidCostSync/GetFluidCostSnapshot',
        false,
        false,
      ),
    } as unknown as grpc.ServiceDefinition;
  }

  getHandlers(): Record<string, grpc.UntypedHandleCall> {
    return {
      StreamFluidCosts: (stream: grpc.ServerDuplexStream<unknown, unknown>) => {
        this.channel = stream;
        log.info('Client connected to fluid cost stream');

        stream.on('data', (data: unknown) => {
          const event = data as FluidCostEvent;
          this.processEvent(event);
        });

        stream.on('end', () => {
          log.info('Client disconnected from fluid cost stream');
          this.channel = null;
        });

        stream.on('error', (err: Error) => {
          log.error('Fluid cost stream error', err);
          this.channel = null;
        });
      },

      GetFluidCostSnapshot: (
        call: grpc.ServerUnaryCall<unknown, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        const req = call.request as { jobId?: string };
        const jobId = req.jobId ?? '';
        const snapshot = this.buildSnapshot(jobId);
        cb(null, snapshot);
      },
    };
  }

  processEvent(event: FluidCostEvent): void {
    this.cumulativeTotal += event.totalCost;

    const existing = this.channelAccumulators.get(event.channelName) ?? {
      pico: 0,
      milli: 0,
      cost: 0,
    };
    existing.pico += event.consumedPicoliters;
    existing.milli += event.consumedMillilitres;
    existing.cost += event.totalCost;
    this.channelAccumulators.set(event.channelName, existing);

    const snapshot = this.buildSnapshot(event.jobId);
    this.snapshots.push(snapshot);

    if (this.channel) {
      try {
        this.channel.write(snapshot);
      } catch (err) {
        log.error('Failed to write to fluid cost stream', err instanceof Error ? err : new Error(String(err)));
      }
    }

    this.emit('fluid-cost', event);
  }

  private buildSnapshot(jobId: string): FluidCostSnapshot {
    const channels: FluidCostSnapshot['channels'] = [];
    for (const [name, acc] of this.channelAccumulators) {
      channels.push({
        channelName: name,
        totalPicoliters: acc.pico,
        totalMillilitres: acc.milli,
        totalCost: acc.cost,
      });
    }

    return {
      jobId,
      timestamp: new Date().toISOString(),
      channels,
      cumulativeTotalCost: this.cumulativeTotal,
      estimatedRemainingCost: 0,
    };
  }

  getCumulativeTotal(): number {
    return this.cumulativeTotal;
  }

  getChannelAccumulator(channelName: string): { pico: number; milli: number; cost: number } | undefined {
    return this.channelAccumulators.get(channelName);
  }

  getSnapshots(): FluidCostSnapshot[] {
    return [...this.snapshots];
  }

  reset(): void {
    this.cumulativeTotal = 0;
    this.channelAccumulators.clear();
    this.snapshots = [];
  }
}
