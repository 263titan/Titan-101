import React from 'react';
import './PlotSyncShell.css';
import { type ToolGroup } from './LeftToolbar.js';
import { DockerTab } from './RightDocker.js';
/** PlotSync exposes one continuous vector-design, plot-and-cut workspace. */
export type PlotSyncWorkspace = 'studio';
export interface PlotSyncShellProps {
    workspace?: PlotSyncWorkspace;
    children: React.ReactNode;
    className?: string;
    /** App-owned Windows title bar and menu bar. Falls back to the standard Titan menu. */
    header?: React.ReactNode;
    /** Persistent document/session strip shown between properties and the canvas rulers. */
    documentTabs?: React.ReactNode;
    /** App-owned one-click production actions shown below the title bar. */
    quickActions?: React.ReactNode;
    /** Context-aware document, object, and typography controls. */
    propertyBar?: React.ReactNode;
    /** Compact page, swatch, and production status strip above the global status bar. */
    footer?: React.ReactNode;
    /** Live workspace status supplied by the host application. */
    statusBar?: React.ReactNode;
    onWorkspaceChange?: (workspace: PlotSyncWorkspace) => void;
    onMenuAction?: (menuId: string, itemId: string) => void;
    /** Optional app-specific registry; PlotSync supplies its complete tool set. */
    toolGroups?: ToolGroup[];
    /** App-specific dockers, such as live cutter setup and hardware preferences. */
    additionalDockerTabs?: DockerTab[];
    /** Complete app-owned docker set. When supplied, no placeholder studio dockers are added. */
    dockerTabs?: DockerTab[];
    /** Makes the rail follow tool choices made from the canvas or keyboard. */
    activeToolId?: string;
    onToolSelect?: (toolId: string) => void;
}
export declare function PlotSyncShell({ workspace, children, className, header, documentTabs, quickActions, propertyBar, footer, statusBar, onMenuAction, toolGroups: suppliedToolGroups, additionalDockerTabs, dockerTabs: suppliedDockerTabs, activeToolId: controlledToolId, onToolSelect, }: PlotSyncShellProps): React.JSX.Element;
//# sourceMappingURL=PlotSyncShell.d.ts.map