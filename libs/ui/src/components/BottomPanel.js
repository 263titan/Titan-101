import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React, { useState, useCallback } from 'react';
import './BottomPanel.css';
export function BottomPanel({ children, className = '', height, resizable = true, defaultHeight = 200, minHeight = 100, maxHeight = 400, }) {
    const [panelHeight, setPanelHeight] = useState(height || defaultHeight);
    const [isResizing, setIsResizing] = useState(false);
    const [isCollapsed, setIsCollapsed] = useState(false);
    const handleMouseDown = useCallback((e) => {
        if (!resizable)
            return;
        setIsResizing(true);
        e.preventDefault();
    }, [resizable]);
    const handleMouseMove = useCallback((e) => {
        if (!isResizing)
            return;
        const newHeight = window.innerHeight - e.clientY;
        if (newHeight >= minHeight && newHeight <= maxHeight) {
            setPanelHeight(newHeight);
        }
    }, [isResizing, minHeight, maxHeight]);
    const handleMouseUp = useCallback(() => {
        setIsResizing(false);
    }, []);
    React.useEffect(() => {
        if (isResizing) {
            window.addEventListener('mousemove', handleMouseMove);
            window.addEventListener('mouseup', handleMouseUp);
            return () => {
                window.removeEventListener('mousemove', handleMouseMove);
                window.removeEventListener('mouseup', handleMouseUp);
            };
        }
        return undefined;
    }, [isResizing, handleMouseMove, handleMouseUp]);
    return (_jsxs("div", { className: `titan-bottom-panel ${className}${isCollapsed ? ' collapsed' : ''}`, style: { height: isCollapsed ? 32 : panelHeight }, children: [_jsxs("div", { className: "titan-bottom-panel-header", children: [_jsxs("div", { className: "titan-bottom-panel-title", children: [_jsx("button", { className: "titan-bottom-panel-collapse", onClick: () => setIsCollapsed(!isCollapsed), title: isCollapsed ? 'Expand' : 'Collapse', children: _jsx("svg", { width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.5", children: _jsx("path", { d: isCollapsed ? 'M4 2l4 4-4 4' : 'M2 4l4 4 4-4', strokeLinecap: "round", strokeLinejoin: "round" }) }) }), _jsx("span", { children: "System Panel" })] }), _jsxs("div", { className: "titan-bottom-panel-tabs", children: [_jsx(BottomPanelTab, { active: true, children: "Queue" }), _jsx(BottomPanelTab, { children: "Log" }), _jsx(BottomPanelTab, { children: "Diagnostics" }), _jsx(BottomPanelTab, { children: "Telemetry" })] })] }), !isCollapsed && _jsx("div", { className: "titan-bottom-panel-content", children: children }), resizable && !isCollapsed && (_jsx("div", { className: `titan-bottom-panel-resize-handle${isResizing ? ' resizing' : ''}`, onMouseDown: handleMouseDown }))] }));
}
function BottomPanelTab({ active, children }) {
    return _jsx("button", { className: `titan-bottom-panel-tab${active ? ' active' : ''}`, children: children });
}
export function SpoolerQueue({ jobs, onJobAction, className = '' }) {
    const statusColors = {
        queued: '#888',
        ripping: '#f59e0b',
        printing: '#10b981',
        completed: '#6366f1',
        error: '#ef4444',
    };
    const statusIcons = {
        queued: '○',
        ripping: '◌',
        printing: '◉',
        completed: '✓',
        error: '✕',
    };
    return (_jsxs("div", { className: `titan-spooler-queue ${className}`, children: [_jsxs("div", { className: "titan-spooler-header", children: [_jsx("span", { className: "titan-spooler-title", children: "Job Queue" }), _jsxs("span", { className: "titan-spooler-count", children: [jobs.length, " jobs"] })] }), _jsxs("div", { className: "titan-spooler-list", children: [jobs.map((job) => (_jsxs("div", { className: "titan-spooler-job", children: [_jsxs("div", { className: "titan-spooler-job-main", children: [_jsx("span", { className: "titan-spooler-status", style: { color: statusColors[job.status] }, children: statusIcons[job.status] }), _jsx("span", { className: "titan-spooler-name", children: job.name }), _jsx("span", { className: "titan-spooler-device", children: job.targetDevice })] }), _jsxs("div", { className: "titan-spooler-job-details", children: [_jsxs("span", { className: "titan-spooler-meta", children: [job.pages, "p \u00D7 ", job.copies, "c"] }), _jsxs("span", { className: "titan-spooler-meta", children: [Math.round(job.inkConsumption), "mL"] }), _jsxs("span", { className: "titan-spooler-meta", children: [Math.round(job.estimatedTime / 60), "m"] }), job.progress !== undefined && (_jsx("div", { className: "titan-spooler-progress", children: _jsx("div", { className: "titan-spooler-progress-bar", style: { width: `${job.progress}%` } }) }))] })] }, job.id))), jobs.length === 0 && _jsx("div", { className: "titan-spooler-empty", children: "No jobs in queue" })] })] }));
}
export function DeviceLog({ entries, className = '', maxEntries = 100 }) {
    const levelColors = {
        info: '#10b981',
        warning: '#f59e0b',
        error: '#ef4444',
        debug: '#6366f1',
    };
    const displayEntries = entries.slice(-maxEntries);
    return (_jsxs("div", { className: `titan-device-log ${className}`, children: [_jsxs("div", { className: "titan-log-header", children: [_jsx("span", { className: "titan-log-title", children: "Device Communications Log" }), _jsxs("span", { className: "titan-log-count", children: [entries.length, " entries"] })] }), _jsxs("div", { className: "titan-log-list", children: [displayEntries.map((entry) => (_jsxs("div", { className: "titan-log-entry", children: [_jsx("span", { className: "titan-log-timestamp", children: entry.timestamp.toLocaleTimeString() }), _jsx("span", { className: "titan-log-level", style: { color: levelColors[entry.level] }, children: entry.level.toUpperCase() }), _jsx("span", { className: "titan-log-source", children: entry.source }), _jsx("span", { className: "titan-log-message", children: entry.message })] }, entry.id))), entries.length === 0 && _jsx("div", { className: "titan-log-empty", children: "No log entries" })] })] }));
}
export function HardwareDiagnostics({ metrics, deviceName, connectionStatus, className = '', }) {
    const statusColors = {
        normal: '#10b981',
        warning: '#f59e0b',
        critical: '#ef4444',
    };
    const connectionColors = {
        connected: '#10b981',
        disconnected: '#888',
        error: '#ef4444',
    };
    return (_jsxs("div", { className: `titan-hardware-diagnostics ${className}`, children: [_jsxs("div", { className: "titan-diagnostics-header", children: [_jsx("span", { className: "titan-diagnostics-title", children: "Hardware Diagnostics" }), _jsx("span", { className: "titan-diagnostics-status", style: { color: connectionColors[connectionStatus] }, children: connectionStatus.toUpperCase() })] }), _jsx("div", { className: "titan-diagnostics-device", children: _jsx("span", { className: "titan-diagnostics-device-name", children: deviceName }) }), _jsx("div", { className: "titan-diagnostics-metrics", children: metrics.map((metric) => (_jsxs("div", { className: "titan-diagnostic-metric", children: [_jsxs("div", { className: "titan-diagnostic-metric-header", children: [_jsx("span", { className: "titan-diagnostic-name", children: metric.name }), _jsx("span", { className: "titan-diagnostic-status", style: { color: statusColors[metric.status] }, children: metric.status.toUpperCase() })] }), _jsxs("div", { className: "titan-diagnostic-value", children: [_jsx("span", { className: "titan-diagnostic-number", children: metric.value.toFixed(2) }), _jsx("span", { className: "titan-diagnostic-unit", children: metric.unit })] }), metric.min !== undefined && metric.max !== undefined && (_jsxs("div", { className: "titan-diagnostic-range", children: [_jsx("span", { className: "titan-diagnostic-range-min", children: metric.min }), _jsx("div", { className: "titan-diagnostic-range-bar", children: _jsx("div", { className: "titan-diagnostic-range-fill", style: {
                                            left: `${((metric.min || 0) / (metric.max || 1)) * 100}%`,
                                            width: `${((metric.value - (metric.min || 0)) / ((metric.max || 1) - (metric.min || 0))) * 100}%`,
                                            backgroundColor: statusColors[metric.status],
                                        } }) }), _jsx("span", { className: "titan-diagnostic-range-max", children: metric.max })] }))] }, metric.id))) })] }));
}
export function EngineTelemetry({ data, className = '' }) {
    return (_jsxs("div", { className: `titan-engine-telemetry ${className}`, children: [_jsxs("div", { className: "titan-telemetry-header", children: [_jsx("span", { className: "titan-telemetry-title", children: "Engine Telemetry" }), _jsxs("span", { className: "titan-telemetry-count", children: [data.length, " engines"] })] }), _jsx("div", { className: "titan-telemetry-grid", children: data.map((engine) => (_jsxs("div", { className: "titan-telemetry-card", children: [_jsxs("div", { className: "titan-telemetry-card-header", children: [_jsx("span", { className: "titan-telemetry-engine-name", children: engine.engineName }), _jsxs("span", { className: "titan-telemetry-uptime", children: [Math.round(engine.uptime / 60), "m uptime"] })] }), _jsxs("div", { className: "titan-telemetry-metrics", children: [_jsxs("div", { className: "titan-telemetry-metric", children: [_jsx("span", { className: "titan-telemetry-label", children: "Memory" }), _jsx("div", { className: "titan-telemetry-bar", children: _jsx("div", { className: "titan-telemetry-bar-fill", style: { width: `${(engine.memoryUsage / 4096) * 100}%` } }) }), _jsxs("span", { className: "titan-telemetry-value", children: [engine.memoryUsage.toFixed(0), " MB"] })] }), _jsxs("div", { className: "titan-telemetry-metric", children: [_jsx("span", { className: "titan-telemetry-label", children: "CPU" }), _jsx("div", { className: "titan-telemetry-bar", children: _jsx("div", { className: "titan-telemetry-bar-fill", style: { width: `${engine.cpuUsage}%` } }) }), _jsxs("span", { className: "titan-telemetry-value", children: [engine.cpuUsage.toFixed(1), "%"] })] }), _jsxs("div", { className: "titan-telemetry-metric", children: [_jsx("span", { className: "titan-telemetry-label", children: "Buffer Pool" }), _jsx("div", { className: "titan-telemetry-bar", children: _jsx("div", { className: "titan-telemetry-bar-fill", style: { width: `${engine.bufferPoolUtilization}%` } }) }), _jsxs("span", { className: "titan-telemetry-value", children: [engine.bufferPoolUtilization.toFixed(1), "%"] })] }), _jsxs("div", { className: "titan-telemetry-stats", children: [_jsxs("span", { className: "titan-telemetry-stat", children: [engine.threadCount, " threads"] }), _jsxs("span", { className: "titan-telemetry-stat", children: [engine.operationsPerSecond.toFixed(0), " ops/s"] }), _jsxs("span", { className: "titan-telemetry-stat", children: [engine.cacheHitRate.toFixed(1), "% cache"] })] })] })] }, engine.engineName))) })] }));
}
//# sourceMappingURL=BottomPanel.js.map