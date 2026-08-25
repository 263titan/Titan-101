import React from 'react';
import './PrintSyncShell.css';
export type PrintSyncWorkspace = 'dtf' | 'uv-flatbed' | 'eco-solvent' | 'sublimation' | 'latex' | 'aqueous' | 'hard-solvent' | 'dtg';
export interface PrintSyncShellProps {
    workspace: PrintSyncWorkspace;
    children: React.ReactNode;
    className?: string;
    onWorkspaceChange?: (workspace: PrintSyncWorkspace) => void;
    onMenuAction?: (menuId: string, itemId: string) => void;
    onToolSelect?: (toolId: string) => void;
}
export declare function PrintSyncShell({ workspace, children, className, onWorkspaceChange, onMenuAction, onToolSelect, }: PrintSyncShellProps): React.JSX.Element;
//# sourceMappingURL=PrintSyncShell.d.ts.map