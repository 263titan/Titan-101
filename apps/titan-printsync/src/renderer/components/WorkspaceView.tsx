import type { WorkspaceId } from '../workspace-config.js';
import { RIPWorkspace } from './workspaces/RIPWorkspace.js';
import { DTFWorkspace } from './workspaces/DTFWorkspace.js';
import { UVWorkspace } from './workspaces/UVWorkspace.js';
import { EcoSolventWorkspace } from './workspaces/EcoSolventWorkspace.js';
import { SublimationWorkspace } from './workspaces/SublimationWorkspace.js';
import { LatexWorkspace } from './workspaces/LatexWorkspace.js';
import { AqueousWorkspace } from './workspaces/AqueousWorkspace.js';
import { HardSolventWorkspace } from './workspaces/HardSolventWorkspace.js';
import { DTGWorkspace } from './workspaces/DTGWorkspace.js';

interface Props {
  workspace: WorkspaceId;
  onBack: () => void;
}

export function WorkspaceView({ workspace, onBack }: Props) {
  switch (workspace) {
    case 'uv-flatbed':
      return <UVWorkspace onBack={onBack} />;
    case 'dtf':
      return <DTFWorkspace onBack={onBack} />;
    case 'eco-solvent':
      return <EcoSolventWorkspace onBack={onBack} />;
    case 'sublimation':
      return <SublimationWorkspace onBack={onBack} />;
    case 'latex':
      return <LatexWorkspace onBack={onBack} />;
    case 'aqueous':
      return <AqueousWorkspace onBack={onBack} />;
    case 'hard-solvent':
      return <HardSolventWorkspace onBack={onBack} />;
    case 'dtg':
      return <DTGWorkspace onBack={onBack} />;
    default:
      return <RIPWorkspace onBack={onBack} />;
  }
}
