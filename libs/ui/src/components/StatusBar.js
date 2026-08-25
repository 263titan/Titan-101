import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import './StatusBar.css';
export function StatusBar({ leftWidgets = [], rightWidgets = [], className = '' }) {
    return (_jsxs("div", { className: `titan-status-bar ${className}`, children: [_jsx("div", { className: "titan-status-bar-left", children: leftWidgets.map((widget, index) => (_jsxs(React.Fragment, { children: [index > 0 && widget.separator !== false && _jsx("div", { className: "titan-status-separator" }), _jsx("div", { className: `titan-status-widget ${widget.className || ''}`, children: widget.content })] }, widget.id))) }), _jsx("div", { className: "titan-status-spacer" }), _jsx("div", { className: "titan-status-bar-right", children: rightWidgets.map((widget, index) => (_jsxs(React.Fragment, { children: [index > 0 && widget.separator !== false && _jsx("div", { className: "titan-status-separator" }), _jsx("div", { className: `titan-status-widget ${widget.className || ''}`, children: widget.content })] }, widget.id))) })] }));
}
export function CursorPosition({ x, y, unit = 'mm' }) {
    return (_jsxs("div", { className: "titan-cursor-position", children: [_jsx("span", { className: "titan-cursor-label", children: "X:" }), _jsx("span", { className: "titan-cursor-value", children: x.toFixed(2) }), _jsx("span", { className: "titan-cursor-unit", children: unit }), _jsx("span", { className: "titan-cursor-label", children: "Y:" }), _jsx("span", { className: "titan-cursor-value", children: y.toFixed(2) }), _jsx("span", { className: "titan-cursor-unit", children: unit })] }));
}
export function SelectionSpecs({ count, type, dimensions }) {
    if (count === 0) {
        return (_jsx("div", { className: "titan-selection-specs", children: _jsx("span", { className: "titan-selection-empty", children: "No selection" }) }));
    }
    return (_jsxs("div", { className: "titan-selection-specs", children: [_jsx("span", { className: "titan-selection-count", children: count }), _jsxs("span", { className: "titan-selection-label", children: ["object", count !== 1 ? 's' : ''] }), type && (_jsxs(_Fragment, { children: [_jsx("span", { className: "titan-selection-sep", children: "\u00B7" }), _jsx("span", { className: "titan-selection-type", children: type })] })), dimensions && (_jsxs(_Fragment, { children: [_jsx("span", { className: "titan-selection-sep", children: "\u00B7" }), _jsxs("span", { className: "titan-selection-dim", children: [dimensions.width.toFixed(1), " \u00D7 ", dimensions.height.toFixed(1)] })] }))] }));
}
export function ICCProfile({ profile, certified = false, renderingIntent }) {
    return (_jsxs("div", { className: "titan-icc-profile", children: [certified && _jsx("span", { className: "titan-icc-certified", children: "\u2713" }), _jsx("span", { className: "titan-icc-name", children: profile }), renderingIntent && (_jsxs(_Fragment, { children: [_jsx("span", { className: "titan-icc-sep", children: "\u00B7" }), _jsx("span", { className: "titan-icc-intent", children: renderingIntent })] }))] }));
}
export function BufferPool({ used, total, unit = 'MB', cacheHitRate }) {
    const percentage = (used / total) * 100;
    const displayUsed = unit === 'GB' ? (used / 1024).toFixed(1) : used.toFixed(0);
    const displayTotal = unit === 'GB' ? (total / 1024).toFixed(1) : total.toFixed(0);
    return (_jsxs("div", { className: "titan-buffer-pool", children: [_jsx("span", { className: "titan-buffer-label", children: "Buffer:" }), _jsx("div", { className: "titan-buffer-bar", children: _jsx("div", { className: "titan-buffer-fill", style: { width: `${percentage}%` } }) }), _jsxs("span", { className: "titan-buffer-value", children: [displayUsed, "/", displayTotal, " ", unit] }), cacheHitRate !== undefined && (_jsxs(_Fragment, { children: [_jsx("span", { className: "titan-buffer-sep", children: "\u00B7" }), _jsxs("span", { className: "titan-buffer-cache", children: [cacheHitRate.toFixed(0), "% hit"] })] }))] }));
}
export function LicenseStatus({ status, tier, expiry }) {
    const statusConfig = {
        active: { color: '#10b981', label: 'ACTIVE' },
        trial: { color: '#f59e0b', label: 'TRIAL' },
        expired: { color: '#ef4444', label: 'EXPIRED' },
        invalid: { color: '#ef4444', label: 'INVALID' },
    };
    const config = statusConfig[status];
    return (_jsxs("div", { className: "titan-license-status", children: [_jsx("span", { className: "titan-license-indicator", style: { background: config.color } }), _jsx("span", { className: "titan-license-label", style: { color: config.color }, children: config.label }), tier && (_jsxs(_Fragment, { children: [_jsx("span", { className: "titan-license-sep", children: "\u00B7" }), _jsx("span", { className: "titan-license-tier", children: tier })] })), expiry && status === 'trial' && (_jsxs(_Fragment, { children: [_jsx("span", { className: "titan-license-sep", children: "\u00B7" }), _jsxs("span", { className: "titan-license-expiry", children: [Math.ceil((expiry.getTime() - Date.now()) / (1000 * 60 * 60 * 24)), "d left"] })] }))] }));
}
export function ZoomWidget({ zoom, onZoomIn, onZoomOut, onZoomReset }) {
    return (_jsxs("div", { className: "titan-zoom-widget", children: [_jsx("button", { className: "titan-zoom-btn", onClick: onZoomOut, title: "Zoom out", children: _jsxs("svg", { width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.5", children: [_jsx("circle", { cx: "5", cy: "5", r: "3" }), _jsx("path", { d: "M8 8l2.5 2.5" }), _jsx("path", { d: "M3 5h4" })] }) }), _jsxs("span", { className: "titan-zoom-value", children: [Math.round(zoom * 100), "%"] }), _jsx("button", { className: "titan-zoom-btn", onClick: onZoomIn, title: "Zoom in", children: _jsxs("svg", { width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.5", children: [_jsx("circle", { cx: "5", cy: "5", r: "3" }), _jsx("path", { d: "M8 8l2.5 2.5" }), _jsx("path", { d: "M3 5h4M5 3v4" })] }) }), _jsx("button", { className: "titan-zoom-btn", onClick: onZoomReset, title: "Reset zoom", children: _jsx("svg", { width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.5", children: _jsx("path", { d: "M2 4V2a1 1 0 011-1h2M9 2h2a1 1 0 011 1v2M10 9v2a1 1 0 01-1 1H8M4 10H2a1 1 0 01-1-1V8" }) }) })] }));
}
export function ToolInfo({ tool, shortcut, engine }) {
    return (_jsxs("div", { className: "titan-tool-info", children: [_jsx("span", { className: "titan-tool-name", children: tool }), shortcut && (_jsxs(_Fragment, { children: [_jsx("span", { className: "titan-tool-sep", children: "\u00B7" }), _jsx("span", { className: "titan-tool-shortcut", children: shortcut })] })), engine && (_jsxs(_Fragment, { children: [_jsx("span", { className: "titan-tool-sep", children: "\u00B7" }), _jsx("span", { className: "titan-tool-engine", children: engine })] }))] }));
}
export function DefaultStatusBar({ cursorX, cursorY, selectionCount, selectionType, selectionDimensions, iccProfile, iccCertified, bufferUsed, bufferTotal, cacheHitRate, licenseStatus, licenseTier, licenseExpiry, zoom, activeTool, toolShortcut, toolEngine, onZoomIn, onZoomOut, onZoomReset, className = '', }) {
    const leftWidgets = [
        {
            id: 'cursor',
            content: _jsx(CursorPosition, { x: cursorX, y: cursorY }),
        },
        {
            id: 'selection',
            content: (_jsx(SelectionSpecs, { count: selectionCount, type: selectionType, dimensions: selectionDimensions })),
        },
        {
            id: 'tool',
            content: _jsx(ToolInfo, { tool: activeTool, shortcut: toolShortcut, engine: toolEngine }),
        },
    ];
    const rightWidgets = [
        {
            id: 'icc',
            content: _jsx(ICCProfile, { profile: iccProfile, certified: iccCertified }),
        },
        {
            id: 'buffer',
            content: _jsx(BufferPool, { used: bufferUsed, total: bufferTotal, cacheHitRate: cacheHitRate }),
        },
        {
            id: 'zoom',
            content: (_jsx(ZoomWidget, { zoom: zoom, onZoomIn: onZoomIn, onZoomOut: onZoomOut, onZoomReset: onZoomReset })),
        },
        {
            id: 'license',
            content: _jsx(LicenseStatus, { status: licenseStatus, tier: licenseTier, expiry: licenseExpiry }),
        },
    ];
    return _jsx(StatusBar, { leftWidgets: leftWidgets, rightWidgets: rightWidgets, className: className });
}
export const HardwareBufferGauge = ({ bytesUsed, totalCapacity, className = '', }) => {
    const percentage = Math.min(100, Math.max(0, (bytesUsed / totalCapacity) * 100));
    let statusColor = 'bg-emerald-500 text-emerald-400';
    let badgeText = 'NOMINAL';
    let isAlarm = false;
    if (percentage >= 90) {
        statusColor = 'bg-rose-500 text-rose-400';
        badgeText = 'HIGH WATERMARK';
        isAlarm = true;
    }
    else if (percentage >= 50) {
        statusColor = 'bg-amber-500 text-amber-400';
        badgeText = 'THROTTLED';
    }
    return (_jsxs("div", { className: `flex items-center gap-3 bg-slate-900/90 px-3 py-1.5 rounded-lg border border-slate-800 ${className}`, children: [_jsxs("div", { className: "flex flex-col gap-1 w-28", children: [_jsxs("div", { className: "flex justify-between text-[10px] font-mono font-medium text-slate-400", children: [_jsx("span", { children: "BUF" }), _jsxs("span", { children: [percentage.toFixed(0), "%"] })] }), _jsx("div", { className: "w-full h-1.5 bg-slate-800 rounded-full overflow-hidden", children: _jsx("div", { className: `h-full transition-all duration-300 ${statusColor.split(' ')[0]} ${isAlarm ? 'animate-pulse' : ''}`, style: { width: `${percentage}%` } }) })] }), _jsx("span", { className: `text-[9px] font-mono px-1.5 py-0.5 rounded border border-current font-semibold ${statusColor.split(' ')[1]} bg-slate-950`, children: badgeText })] }));
};
//# sourceMappingURL=StatusBar.js.map