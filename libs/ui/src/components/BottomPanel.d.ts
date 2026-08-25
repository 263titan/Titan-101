import React from 'react';
import './BottomPanel.css';
export interface BottomPanelProps {
    children: React.ReactNode;
    className?: string;
    height?: number;
    resizable?: boolean;
    defaultHeight?: number;
    minHeight?: number;
    maxHeight?: number;
}
export declare function BottomPanel({ children, className, height, resizable, defaultHeight, minHeight, maxHeight, }: BottomPanelProps): React.JSX.Element;
export interface SpoolerJob {
    id: string;
    name: string;
    targetDevice: string;
    status: 'queued' | 'ripping' | 'printing' | 'completed' | 'error';
    pages: number;
    copies: number;
    estimatedTime: number;
    inkConsumption: number;
    progress?: number;
}
export interface SpoolerQueueProps {
    jobs: SpoolerJob[];
    onJobAction?: (jobId: string, action: string) => void;
    className?: string;
}
export declare function SpoolerQueue({ jobs, onJobAction, className }: SpoolerQueueProps): React.JSX.Element;
export interface LogEntry {
    id: string;
    timestamp: Date;
    level: 'info' | 'warning' | 'error' | 'debug';
    source: string;
    message: string;
}
export interface DeviceLogProps {
    entries: LogEntry[];
    className?: string;
    maxEntries?: number;
}
export declare function DeviceLog({ entries, className, maxEntries }: DeviceLogProps): React.JSX.Element;
export interface DiagnosticMetric {
    id: string;
    name: string;
    value: number;
    unit: string;
    status: 'normal' | 'warning' | 'critical';
    min?: number;
    max?: number;
}
export interface HardwareDiagnosticsProps {
    metrics: DiagnosticMetric[];
    deviceName: string;
    connectionStatus: 'connected' | 'disconnected' | 'error';
    className?: string;
}
export declare function HardwareDiagnostics({ metrics, deviceName, connectionStatus, className, }: HardwareDiagnosticsProps): React.JSX.Element;
export interface TelemetryData {
    engineName: string;
    uptime: number;
    memoryUsage: number;
    cpuUsage: number;
    threadCount: number;
    operationsPerSecond: number;
    bufferPoolSize: number;
    bufferPoolUtilization: number;
    cacheHitRate: number;
}
export interface EngineTelemetryProps {
    data: TelemetryData[];
    className?: string;
}
export declare function EngineTelemetry({ data, className }: EngineTelemetryProps): React.JSX.Element;
//# sourceMappingURL=BottomPanel.d.ts.map