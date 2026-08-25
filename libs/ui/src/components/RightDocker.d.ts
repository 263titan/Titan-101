import React from 'react';
import './RightDocker.css';
export interface DockerTab {
    id: string;
    label: string;
    icon?: React.ReactNode;
    content: React.ReactNode;
    badge?: string | number;
    disabled?: boolean;
}
export interface RightDockerProps {
    tabs: DockerTab[];
    defaultTab?: string;
    className?: string;
    onTabChange?: (tabId: string) => void;
    width?: number;
    resizable?: boolean;
}
export declare function RightDocker({ tabs, defaultTab, className, onTabChange, width, resizable, }: RightDockerProps): React.JSX.Element;
export interface DockerPanelProps {
    title: string;
    children: React.ReactNode;
    actions?: React.ReactNode;
    collapsible?: boolean;
    defaultCollapsed?: boolean;
}
export declare function DockerPanel({ title, children, actions, collapsible, defaultCollapsed, }: DockerPanelProps): React.JSX.Element;
export interface NestingDockerProps {
    rollWidth: number;
    clearance: number;
    margin: number;
    rotations: string[];
    engineMode: 'fast' | 'balanced' | 'deep';
    yield?: number;
    runtime?: number;
    partsPlaced?: number;
    totalParts?: number;
    onRunNest: () => void;
    onExportReport: () => void;
    onChange: (field: string, value: number | string) => void;
}
export declare function NestingDocker({ rollWidth, clearance, margin, rotations, engineMode, yield: yieldValue, runtime, partsPlaced, totalParts, onRunNest, onExportReport, onChange, }: NestingDockerProps): React.JSX.Element;
export interface ColorDockerProps {
    mediaProfile: string;
    renderingIntent: string;
    inkLimits: {
        c: number;
        m: number;
        y: number;
        k: number;
        total: number;
    };
    softProofEnabled: boolean;
    gamutWarningEnabled: boolean;
    onProfileChange: (profile: string) => void;
    onIntentChange: (intent: string) => void;
    onInkLimitChange: (channel: string, value: number) => void;
    onSoftProofToggle: (enabled: boolean) => void;
    onGamutWarningToggle: (enabled: boolean) => void;
}
export declare function ColorDocker({ mediaProfile, renderingIntent, inkLimits, softProofEnabled, gamutWarningEnabled, onProfileChange, onIntentChange, onInkLimitChange, onSoftProofToggle, onGamutWarningToggle, }: ColorDockerProps): React.JSX.Element;
export interface PropertiesInspectorProps {
    object?: {
        x: number;
        y: number;
        width: number;
        height: number;
        rotation: number;
        opacity: number;
        fill?: string;
        stroke?: string;
        strokeWidth?: number;
    };
    onChange: (field: string, value: number | string) => void;
}
export declare function PropertiesInspector({ object, onChange }: PropertiesInspectorProps): React.JSX.Element;
//# sourceMappingURL=RightDocker.d.ts.map