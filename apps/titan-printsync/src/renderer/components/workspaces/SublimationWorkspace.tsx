import { MODULE_CONFIGS } from '../../lib/module-config.js';
import { WorkspaceModuleShell } from './WorkspaceModuleShell.js';

interface Props { onBack: () => void }

export function SublimationWorkspace({ onBack }: Props) {
  return <WorkspaceModuleShell config={MODULE_CONFIGS.sublimation} onBack={onBack} />;
}
