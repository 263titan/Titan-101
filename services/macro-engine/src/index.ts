import { createLogger } from '@titan/common';

const log = createLogger('macro-engine');

export interface MacroAction {
  type: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: any;
  timestamp: number;
}

export class MacroRecorder {
  private isRecording = false;
  private actions: MacroAction[] = [];
  private currentMacroName: string | null = null;

  startRecording(macroName: string) {
    if (this.isRecording) {
      throw new Error('Already recording a macro');
    }
    this.isRecording = true;
    this.currentMacroName = macroName;
    this.actions = [];
    log.info(`Started recording macro: ${macroName}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  recordAction(type: string, payload: any) {
    if (!this.isRecording) return;
    this.actions.push({ type, payload, timestamp: Date.now() });
    log.debug(`Recorded action: ${type}`);
  }

  stopRecording() {
    if (!this.isRecording) return null;
    this.isRecording = false;
    log.info(`Stopped recording macro: ${this.currentMacroName}. Total actions: ${this.actions.length}`);
    return {
      name: this.currentMacroName,
      actions: [...this.actions],
    };
  }
}

export function startMacroEngine() {
  log.info('Starting Macro Engine service...');
  const recorder = new MacroRecorder();
  
  // Example dummy simulation of a recording session
  recorder.startRecording('import_and_rip');
  recorder.recordAction('IMPORT_FILE', { filename: 'decal.pdf' });
  recorder.recordAction('ADD_REGISTRATION_MARKS', { type: 'BARCODE', size: 5 });
  recorder.recordAction('SEND_TO_RIP', { queue: 'printer_01' });
  const savedMacro = recorder.stopRecording();
  
  log.info('Saved Macro Data', savedMacro ?? {});
}

if (typeof require !== 'undefined' && require.main === module) {
  startMacroEngine();
}
