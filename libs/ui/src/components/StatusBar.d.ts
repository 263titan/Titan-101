import React from 'react';
import './StatusBar.css';
export interface StatusBarWidget {
    id: string;
    content: React.ReactNode;
    separator?: boolean;
    className?: string;
}
export interface StatusBarProps {
    leftWidgets?: StatusBarWidget[];
    rightWidgets?: StatusBarWidget[];
    className?: string;
}
export declare function StatusBar({ leftWidgets, rightWidgets, className }: StatusBarProps): React.JSX.Element;
export interface CursorPositionProps {
    x: number;
    y: number;
    unit?: 'mm' | 'in' | 'pt' | 'px';
}
export declare function CursorPosition({ x, y, unit }: CursorPositionProps): React.JSX.Element;
export interface SelectionSpecsProps {
    count: number;
    type?: string;
    dimensions?: {
        width: number;
        height: number;
    };
}
export declare function SelectionSpecs({ count, type, dimensions }: SelectionSpecsProps): React.JSX.Element;
export interface ICCProfileProps {
    profile: string;
    certified?: boolean;
    renderingIntent?: string;
}
export declare function ICCProfile({ profile, certified, renderingIntent }: ICCProfileProps): React.JSX.Element;
export interface BufferPoolProps {
    used: number;
    total: number;
    unit?: 'MB' | 'GB';
    cacheHitRate?: number;
}
export declare function BufferPool({ used, total, unit, cacheHitRate }: BufferPoolProps): React.JSX.Element;
export interface LicenseStatusProps {
    status: 'active' | 'trial' | 'expired' | 'invalid';
    tier?: string;
    expiry?: Date;
}
export declare function LicenseStatus({ status, tier, expiry }: LicenseStatusProps): React.JSX.Element;
export interface ZoomWidgetProps {
    zoom: number;
    onZoomIn?: () => void;
    onZoomOut?: () => void;
    onZoomReset?: () => void;
}
export declare function ZoomWidget({ zoom, onZoomIn, onZoomOut, onZoomReset }: ZoomWidgetProps): React.JSX.Element;
export interface ToolInfoProps {
    tool: string;
    shortcut?: string;
    engine?: string;
}
export declare function ToolInfo({ tool, shortcut, engine }: ToolInfoProps): React.JSX.Element;
export interface DefaultStatusBarProps {
    cursorX: number;
    cursorY: number;
    selectionCount: number;
    selectionType?: string;
    selectionDimensions?: {
        width: number;
        height: number;
    };
    iccProfile: string;
    iccCertified?: boolean;
    bufferUsed: number;
    bufferTotal: number;
    cacheHitRate?: number;
    licenseStatus: 'active' | 'trial' | 'expired' | 'invalid';
    licenseTier?: string;
    licenseExpiry?: Date;
    zoom: number;
    activeTool: string;
    toolShortcut?: string;
    toolEngine?: string;
    onZoomIn?: () => void;
    onZoomOut?: () => void;
    onZoomReset?: () => void;
    className?: string;
}
export declare function DefaultStatusBar({ cursorX, cursorY, selectionCount, selectionType, selectionDimensions, iccProfile, iccCertified, bufferUsed, bufferTotal, cacheHitRate, licenseStatus, licenseTier, licenseExpiry, zoom, activeTool, toolShortcut, toolEngine, onZoomIn, onZoomOut, onZoomReset, className, }: DefaultStatusBarProps): React.JSX.Element;
export interface BufferGaugeProps {
    bytesUsed: number;
    totalCapacity: number;
    className?: string;
}
export declare const HardwareBufferGauge: React.FC<BufferGaugeProps>;
//# sourceMappingURL=StatusBar.d.ts.map