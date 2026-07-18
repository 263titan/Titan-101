import { createLogger } from '@titan/common';
const log = createLogger('titanflow:pipelines');

export interface PipelineStep { name: string; service: string; rpc: string; required: boolean; retries: number; timeoutMs: number; }
export interface Pipeline { id: string; name: string; description: string; steps: PipelineStep[]; }

const BUILT_IN: Pipeline[] = [
  { id:'print-basic',    name:'Basic Print',     description:'Preflight → RIP → Print',
    steps:[{name:'preflight',service:'import-authority',rpc:'ScanFile',required:true,retries:0,timeoutMs:30000},{name:'rip',service:'titanrippen',rpc:'RipJob',required:true,retries:1,timeoutMs:300000},{name:'print',service:'devicesync',rpc:'SendJob',required:true,retries:2,timeoutMs:600000}] },
  { id:'cut-basic',      name:'Basic Cut',       description:'Preflight → Optimise → Cut',
    steps:[{name:'preflight',service:'import-authority',rpc:'ScanFile',required:true,retries:0,timeoutMs:30000},{name:'optimise',service:'truepath',rpc:'OptimisePath',required:true,retries:1,timeoutMs:60000},{name:'cut',service:'devicesync',rpc:'SendJob',required:true,retries:2,timeoutMs:300000}] },
  { id:'print-and-cut',  name:'Print & Cut',     description:'Preflight → RIP → Print → Align → Optimise → Cut',
    steps:[{name:'preflight',service:'import-authority',rpc:'ScanFile',required:true,retries:0,timeoutMs:30000},{name:'rip',service:'titanrippen',rpc:'RipJob',required:true,retries:1,timeoutMs:300000},{name:'print',service:'devicesync',rpc:'SendJob',required:true,retries:2,timeoutMs:600000},{name:'align',service:'plotvision',rpc:'DetectMarks',required:false,retries:1,timeoutMs:60000},{name:'optimise',service:'truepath',rpc:'OptimisePath',required:true,retries:1,timeoutMs:60000},{name:'cut',service:'devicesync',rpc:'SendJob',required:true,retries:2,timeoutMs:300000}] },
  { id:'preflight-only', name:'Preflight Only',  description:'Validate files without processing',
    steps:[{name:'preflight',service:'import-authority',rpc:'ScanFile',required:true,retries:0,timeoutMs:30000}] },
];

export class PipelineRegistry {
  private readonly pMap = new Map<string, Pipeline>(BUILT_IN.map(p => [p.id, p]));
  get(id: string): Pipeline | undefined { return this.pMap.get(id); }
  list(): Pipeline[] { return Array.from(this.pMap.values()); }
  register(p: Pipeline): void { this.pMap.set(p.id, p); log.info('Pipeline registered', { id: p.id }); }
}
