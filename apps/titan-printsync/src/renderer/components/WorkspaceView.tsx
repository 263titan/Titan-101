import { RIPWorkspace } from './workspaces/RIPWorkspace.js';

interface Props {
  workspace: string;
  onBack: () => void;
}

export function WorkspaceView({ onBack }: Props) {
  return <RIPWorkspace onBack={onBack} />;
}