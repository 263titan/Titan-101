import React from 'react';
import './LeftToolbar.css';
export interface ToolDef {
    id: string;
    label: string;
    shortcut?: string;
    icon: React.ReactNode;
    description?: string;
    maturity?: 'stable' | 'beta' | 'preview' | 'planned';
    engine?: string;
    engineMethod?: string;
    disabled?: boolean;
}
export interface ToolGroup {
    id: string;
    name: string;
    tools: ToolDef[];
}
export interface LeftToolbarProps {
    groups: ToolGroup[];
    activeToolId: string;
    onToolSelect: (toolId: string) => void;
    orientation?: 'vertical' | 'horizontal';
    className?: string;
    showFlyout?: boolean;
}
export declare function LeftToolbar({ groups, activeToolId, onToolSelect, orientation, className, showFlyout, }: LeftToolbarProps): React.JSX.Element;
export declare function getPlotSyncToolGroups(): ToolGroup[];
export declare function getPrintSyncToolGroups(): ToolGroup[];
export interface ToolButtonProps {
    icon: React.ComponentType<{
        className?: string;
    }> | React.ReactNode;
    label: string;
    isActive?: boolean;
    onClick: () => void;
    className?: string;
}
export declare const TouchToolButton: React.FC<ToolButtonProps>;
//# sourceMappingURL=LeftToolbar.d.ts.map