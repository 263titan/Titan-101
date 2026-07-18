import { createLogger } from '@titan/common';
import type { QueuedJob } from '../queue/job-queue.js';
const log = createLogger('titanflow:rules');

export interface Rule { id: string; name: string; condition: string; action: string; enabled: boolean; order: number; }
export interface RuleAction { type: 'route'|'set-priority'|'set-device'|'notify'|'reject'; value: string; }

export class RuleEngine {
  private rules: Rule[] = [];
  loadRules(rules: Rule[]): void {
    this.rules = rules.filter(r => r.enabled).sort((a,b) => a.order - b.order);
    log.info('Rules loaded', { count: this.rules.length });
  }
  evaluate(job: QueuedJob): RuleAction | null {
    const ctx = { priority: job.priority, pipelineId: job.pipelineId, metadata: job.metadata };
    for (const rule of this.rules) {
      try {
        const condition = rule.condition
          .replace(/metadata\.(\w+)/g, (_, k: string) => JSON.stringify((ctx.metadata as Record<string,string>)[k] ?? null))
          .replace(/priority/g, JSON.stringify(ctx.priority))
          .replace(/==/g, '===').replace(/!=/g, '!==');
        if (Function(`"use strict"; return (${condition});`)() === true) {
          const [type, ...rest] = rule.action.split(':');
          return { type: (type ?? 'notify') as RuleAction['type'], value: rest.join(':') };
        }
      } catch { /* skip broken rules */ }
    }
    return null;
  }
  applyActions(job: QueuedJob, action: RuleAction): Partial<QueuedJob> {
    switch (action.type) {
      case 'route': return { pipelineId: action.value };
      case 'set-priority': return { priority: action.value as QueuedJob['priority'] };
      case 'set-device': return { deviceId: action.value };
      default: return {};
    }
  }
  validateCondition(condition: string): { valid: boolean; error?: string } {
    try { Function(`"use strict"; return (${condition});`); return { valid: true }; }
    catch(e) { return { valid: false, error: String(e) }; }
  }
}
