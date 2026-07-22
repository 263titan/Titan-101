import { MODULE_CONFIGS } from '../../lib/module-config.js';
import { WorkspaceModuleShell } from './WorkspaceModuleShell.js';

interface Props { onBack: () => void }

export function AqueousWorkspace({ onBack }: Props) {
  return <WorkspaceModuleShell config={MODULE_CONFIGS.aqueous} onBack={onBack} />;
}
