import { createLogger } from '@titan/common';
import type { QueuedJob } from '../queue/job-queue.js';
import { PipelineRegistry } from '../pipelines/pipeline-registry.js';
import { JobQueue } from '../queue/job-queue.js';

const log = createLogger('titanflow:worker');

export interface StepResult {
  success: boolean;
  output?: Record<string, unknown>;
  error?: string;
}

export class PipelineWorker {
  private running = false;
  private processingJob: string | null = null;

  constructor(
    private readonly queue: JobQueue,
    private readonly registry: PipelineRegistry,
    private readonly stepExecutor: (service: string, rpc: string, job: QueuedJob, stepName: string) => Promise<StepResult>,
  ) {}

  async start(): Promise<void> {
    this.running = true;
    log.info('Pipeline worker started');
    this.poll();
  }

  stop(): void {
    this.running = false;
    log.info('Pipeline worker stopped');
  }

  private async poll(): Promise<void> {
    while (this.running) {
      if (!this.processingJob) {
        const job = this.queue.getNext();
        if (job) {
          await this.processJob(job);
        }
      }
      await new Promise(r => setTimeout(r, 1000));
    }
  }

  private async processJob(job: QueuedJob): Promise<void> {
    const pipeline = this.registry.get(job.pipelineId);
    if (!pipeline) {
      this.queue.markFailed(job.id, `Pipeline '${job.pipelineId}' not found`);
      return;
    }

    this.processingJob = job.id;
    this.queue.markRunning(job.id);
    log.info('Processing job', { jobId: job.id, pipeline: pipeline.id });

    try {
      for (let i = 0; i < pipeline.steps.length; i++) {
        const step = pipeline.steps[i]!;
        const progress = Math.round(((i) / pipeline.steps.length) * 100);
        this.queue.updateProgress(job.id, progress, step.name);

        let lastError: string | null = null;
        let success = false;

        for (let attempt = 0; attempt <= step.retries; attempt++) {
          try {
            const result = await Promise.race([
              this.stepExecutor(step.service, step.rpc, job, step.name),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error(`Step '${step.name}' timed out after ${step.timeoutMs}ms`)), step.timeoutMs)
              ),
            ]);

            if (result.success) {
              success = true;
              break;
            }
            lastError = result.error ?? 'Step returned failure';
          } catch (e) {
            lastError = e instanceof Error ? e.message : String(e);
          }
        }

        if (!success) {
          if (step.required) {
            this.queue.markFailed(job.id, `Required step '${step.name}' failed: ${lastError}`);
            this.processingJob = null;
            return;
          }
          log.warn('Optional step failed, continuing', { jobId: job.id, step: step.name, error: lastError });
        }
      }

      this.queue.updateProgress(job.id, 100, 'done');
      this.queue.markCompleted(job.id);
    } catch (e) {
      this.queue.markFailed(job.id, e instanceof Error ? e.message : String(e));
    }

    this.processingJob = null;
  }
}
