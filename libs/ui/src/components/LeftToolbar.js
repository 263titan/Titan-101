import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React, { useState, useCallback, useRef, useEffect } from 'react';
import './LeftToolbar.css';
export function LeftToolbar({ groups, activeToolId, onToolSelect, orientation = 'vertical', className = '', showFlyout = true, }) {
    const [customizerOpen, setCustomizerOpen] = useState(false);
    // A toolbar slot belongs to a tool group, not to an individual tool. Keep
    // the group list unique so a caller cannot accidentally render the same
    // group twice in the rail or in the customizer.
    const uniqueGroups = groups.filter((group, index, allGroups) => allGroups.findIndex((candidate) => candidate.id === group.id) === index);
    const maxVisibleGroups = orientation === 'vertical' ? 10 : 12;
    const [visibleGroupIds, setVisibleGroupIds] = useState(() => uniqueGroups.slice(0, maxVisibleGroups).map((group) => group.id));
    const visibleGroups = uniqueGroups.filter((group) => visibleGroupIds.includes(group.id));
    const handleToolSelect = useCallback((toolId) => {
        onToolSelect(toolId);
    }, [onToolSelect]);
    useEffect(() => {
        if (!customizerOpen)
            return;
        const handler = (e) => {
            const target = e.target;
            if (!target.closest('.titan-toolbar-customizer') && !target.closest('.titan-toolbar-customize')) {
                setCustomizerOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [customizerOpen]);
    const toggleVisibleGroup = useCallback((groupId) => {
        setVisibleGroupIds((current) => {
            if (current.includes(groupId))
                return current.filter((id) => id !== groupId);
            if (current.length >= maxVisibleGroups)
                return current;
            return [...current, groupId];
        });
    }, [maxVisibleGroups]);
    return (_jsxs("div", { className: `titan-left-toolbar titan-toolbar-${orientation} ${className}`, children: [visibleGroups.map((group) => {
                const tool = group.tools.find((candidate) => candidate.id === activeToolId)
                    ?? group.tools.find((candidate) => !candidate.disabled)
                    ?? group.tools[0];
                if (!tool)
                    return null;
                return (_jsx(PinnedToolButton, { group: group, tool: tool, activeToolId: activeToolId, showFlyout: showFlyout, onToolSelect: handleToolSelect }, group.id));
            }), orientation === 'vertical' && (_jsx("button", { type: "button", className: `titan-toolbar-customize${customizerOpen ? ' active' : ''}`, onClick: () => setCustomizerOpen((open) => !open), title: "Customize toolbar", "aria-label": "Customize toolbar", "aria-expanded": customizerOpen, children: "+" })), customizerOpen && (_jsx(ToolbarCustomizer, { groups: uniqueGroups, visibleGroupIds: visibleGroupIds, maxVisibleGroups: maxVisibleGroups, onToggleGroup: toggleVisibleGroup }))] }));
}
function PinnedToolButton({ group, tool, activeToolId, showFlyout, onToolSelect }) {
    const btnRef = useRef(null);
    const [isOpen, setIsOpen] = useState(false);
    const [flyoutPos, setFlyoutPos] = useState(null);
    useEffect(() => {
        if (isOpen && btnRef.current) {
            const rect = btnRef.current.getBoundingClientRect();
            setFlyoutPos({ top: rect.top, left: rect.right + 6 });
        }
        else {
            setFlyoutPos(null);
        }
    }, [isOpen]);
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "titan-tool-group", children: [_jsxs("button", { ref: btnRef, className: `titan-tool-btn${activeToolId === tool.id ? ' active' : ''}${tool.disabled ? ' disabled' : ''}`, onClick: () => !tool.disabled && onToolSelect(tool.id), disabled: !!tool.disabled, title: `${tool.label}${tool.shortcut ? ` (${tool.shortcut})` : ''}`, children: [_jsx("span", { className: "titan-tool-icon", children: tool.icon }), _jsx("span", { className: "titan-tool-maturity", style: { background: maturityColor(tool.maturity) } })] }), showFlyout && group.tools.length > 1 && (_jsx("button", { className: "titan-tool-flyout-trigger", onClick: (event) => {
                            event.stopPropagation();
                            setIsOpen((open) => !open);
                        }, title: `Show ${group.name} tools`, "aria-label": `Show ${group.name} tools`, children: _jsx("svg", { width: "8", height: "8", viewBox: "0 0 8 8", fill: "none", stroke: "currentColor", strokeWidth: "1.5", children: _jsx("path", { d: "M2 3l2 2 2-2", strokeLinecap: "round", strokeLinejoin: "round" }) }) }))] }), isOpen && flyoutPos && showFlyout && (_jsx(ToolFlyout, { group: group, activeToolId: activeToolId, position: flyoutPos, onToolSelect: (toolId) => { onToolSelect(toolId); setIsOpen(false); }, onClose: () => setIsOpen(false) }))] }));
}
function maturityColor(maturity) {
    return {
        stable: '#10b981',
        beta: '#f59e0b',
        preview: '#d1892b',
        planned: '#6b7280',
    }[maturity || 'stable'];
}
function ToolbarCustomizer({ groups, visibleGroupIds, maxVisibleGroups, onToggleGroup }) {
    return (_jsxs("section", { className: "titan-toolbar-customizer", "aria-label": "Customize toolbar", children: [_jsxs("div", { className: "titan-toolbar-customizer-header", children: [_jsxs("div", { children: [_jsx("strong", { children: "Customize Toolbar" }), _jsx("span", { children: "Choose pinned tool groups" })] }), _jsxs("span", { className: "titan-toolbar-customizer-count", children: [visibleGroupIds.length, "/", maxVisibleGroups] })] }), _jsx("div", { className: "titan-toolbar-customizer-list", children: groups.map((group) => (_jsxs("label", { className: `titan-toolbar-customizer-group-row${!visibleGroupIds.includes(group.id) && visibleGroupIds.length >= maxVisibleGroups ? ' at-limit' : ''}`, children: [_jsx("input", { type: "checkbox", checked: visibleGroupIds.includes(group.id), disabled: !visibleGroupIds.includes(group.id) && visibleGroupIds.length >= maxVisibleGroups, onChange: () => onToggleGroup(group.id) }), _jsx("span", { className: "titan-toolbar-customizer-check", "aria-hidden": "true" }), _jsx("span", { className: "titan-toolbar-customizer-icon", children: group.tools[0]?.icon }), _jsx("span", { className: "titan-toolbar-customizer-name", children: group.name }), _jsxs("span", { className: "titan-toolbar-customizer-tools-count", children: [group.tools.length, " tools"] })] }, group.id))) }), _jsx("div", { className: "titan-toolbar-customizer-footer", children: "Each checked group appears once on the rail. Use its flyout arrow to choose a tool." })] }));
}
function ToolGroupButton({ group, activeToolId, activeToolInGroup, isGroupActive, isOpen, showFlyout, onToggle, onOpenFlyout, onToolSelect, }) {
    const btnRef = useRef(null);
    const [flyoutPos, setFlyoutPos] = useState(null);
    useEffect(() => {
        if (isOpen && btnRef.current && showFlyout) {
            const rect = btnRef.current.getBoundingClientRect();
            setFlyoutPos({ top: rect.top, left: rect.right + 6 });
        }
        else {
            setFlyoutPos(null);
        }
    }, [isOpen, showFlyout]);
    const maturityColor = {
        stable: '#10b981',
        beta: '#f59e0b',
        preview: '#d1892b',
        planned: '#6b7280',
    };
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "titan-tool-group", children: [_jsxs("button", { ref: btnRef, className: `titan-tool-btn${isGroupActive ? ' active' : ''}${activeToolInGroup.disabled ? ' disabled' : ''}`, onClick: onToggle, disabled: !!activeToolInGroup.disabled, title: `${activeToolInGroup.label}${activeToolInGroup.shortcut ? ` (${activeToolInGroup.shortcut})` : ''}`, children: [_jsx("span", { className: "titan-tool-icon", children: activeToolInGroup.icon }), _jsx("span", { className: "titan-tool-maturity", style: { background: maturityColor[activeToolInGroup.maturity || 'stable'] } })] }), showFlyout && group.tools.length > 1 && (_jsx("button", { className: "titan-tool-flyout-trigger", onClick: (e) => {
                            e.stopPropagation();
                            onOpenFlyout();
                        }, title: "Show more tools", children: _jsx("svg", { width: "8", height: "8", viewBox: "0 0 8 8", fill: "none", stroke: "currentColor", strokeWidth: "1.5", children: _jsx("path", { d: "M2 3l2 2 2-2", strokeLinecap: "round", strokeLinejoin: "round" }) }) }))] }), isOpen && flyoutPos && showFlyout && (_jsx(ToolFlyout, { group: group, activeToolId: activeToolId, position: flyoutPos, onToolSelect: onToolSelect, onClose: onOpenFlyout }))] }));
}
function ToolFlyout({ group, activeToolId, position, onToolSelect, onClose }) {
    const maturityColor = {
        stable: '#10b981',
        beta: '#f59e0b',
        preview: '#d1892b',
        planned: '#6b7280',
    };
    return (_jsxs("div", { className: "titan-tool-flyout", style: { position: 'fixed', top: position.top, left: position.left, zIndex: 9999 }, onMouseLeave: onClose, children: [_jsx("div", { className: "titan-tool-flyout-header", children: group.name }), _jsx("div", { className: "titan-tool-flyout-grid", children: group.tools.map((tool) => (_jsxs("button", { className: `titan-tool-flyout-item${activeToolId === tool.id ? ' active' : ''}${tool.disabled ? ' disabled' : ''}`, onClick: () => !tool.disabled && onToolSelect(tool.id), disabled: tool.disabled, title: tool.description, children: [_jsx("span", { className: "titan-tool-flyout-icon", children: tool.icon }), _jsx("span", { className: "titan-tool-flyout-label", children: tool.label }), tool.shortcut && _jsx("span", { className: "titan-tool-flyout-shortcut", children: tool.shortcut }), _jsx("span", { className: "titan-tool-flyout-maturity", style: { background: maturityColor[tool.maturity || 'stable'] } })] }, tool.id))) })] }));
}
// ─────────────────────────────────────────────────────────────────────────────
// Default Tool Definitions per Blueprint Specification
// ─────────────────────────────────────────────────────────────────────────────
export function getPlotSyncToolGroups() {
    return [
        {
            id: 'selection',
            name: 'Selection',
            tools: [
                {
                    id: 'select',
                    label: 'Select',
                    shortcut: 'V',
                    icon: (_jsx("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M3 3l10 10M13 3l-10 10" }) })),
                    description: 'Select, move and transform objects',
                    maturity: 'stable',
                    engine: 'titangeometry',
                    engineMethod: 'select',
                },
                {
                    id: 'node-edit',
                    label: 'Node Edit',
                    shortcut: 'A',
                    icon: (_jsxs("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("circle", { cx: "8", cy: "8", r: "2" }), _jsx("path", { d: "M8 2v4M8 10v4M2 8h4M10 8h4" })] })),
                    description: 'Direct select & edit path anchor nodes',
                    maturity: 'stable',
                    engine: 'titangeometry',
                    engineMethod: 'editNodes',
                },
            ],
        },
        {
            id: 'vector-creation',
            name: 'Vector Design',
            tools: [
                {
                    id: 'pen',
                    label: 'Pen Tool',
                    shortcut: 'P',
                    icon: (_jsxs("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M2 14l4-4 6-6 2 2-6 6-4 4" }), _jsx("path", { d: "M6 10l2 2" })] })),
                    description: 'Draw precise bezier vector paths',
                    maturity: 'stable',
                    engine: 'titangeometry',
                    engineMethod: 'drawPath',
                },
                {
                    id: 'rect',
                    label: 'Rectangle',
                    shortcut: 'R',
                    icon: (_jsx("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("rect", { x: "2", y: "3", width: "12", height: "10", rx: "1.5" }) })),
                    description: 'Draw rectangles and rounded boxes',
                    maturity: 'stable',
                    engine: 'titangeometry',
                    engineMethod: 'drawRect',
                },
                {
                    id: 'ellipse',
                    label: 'Ellipse',
                    shortcut: 'O',
                    icon: (_jsx("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("ellipse", { cx: "8", cy: "8", rx: "6", ry: "5" }) })),
                    description: 'Draw circles and ellipses',
                    maturity: 'stable',
                    engine: 'titangeometry',
                    engineMethod: 'drawEllipse',
                },
                {
                    id: 'text',
                    label: 'Text',
                    shortcut: 'T',
                    icon: (_jsx("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M3 4h10M8 4v9M6 13h4" }) })),
                    description: 'Add vector typography and convert to curves',
                    maturity: 'stable',
                    engine: 'titangeometry',
                    engineMethod: 'addText',
                },
            ],
        },
        {
            id: 'contour-cut',
            name: 'Contour & Print-Cut',
            tools: [
                {
                    id: 'contour',
                    label: 'Contour Cutline',
                    shortcut: 'C',
                    icon: (_jsxs("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("rect", { x: "3", y: "3", width: "10", height: "10", rx: "2" }), _jsx("rect", { x: "5", y: "5", width: "6", height: "6", rx: "1" })] })),
                    description: 'Generate offset contour cutlines (Kiss Cut / Perf Cut)',
                    maturity: 'stable',
                    engine: 'titangeometry',
                    engineMethod: 'generateContour',
                },
                {
                    id: 'regmark',
                    label: 'Reg Marks',
                    shortcut: 'M',
                    icon: (_jsxs("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("circle", { cx: "8", cy: "8", r: "5" }), _jsx("circle", { cx: "8", cy: "8", r: "2" }), _jsx("path", { d: "M8 1v2M8 13v2M1 8h2M13 8h2" })] })),
                    description: 'Place 4-point optical camera registration marks',
                    maturity: 'stable',
                    engine: 'plotvision-engine',
                    engineMethod: 'placeRegMark',
                },
                {
                    id: 'weeding',
                    label: 'Weed Lines',
                    shortcut: 'W',
                    icon: (_jsxs("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("rect", { x: "3", y: "3", width: "10", height: "10", rx: "2" }), _jsx("path", { d: "M3 8h10M8 3v10" })] })),
                    description: 'Generate vinyl easy-weeding border lines',
                    maturity: 'stable',
                    engine: 'titangeometry',
                    engineMethod: 'generateWeedingLines',
                },
            ],
        },
        {
            id: 'production-cut',
            name: 'Plot & Production',
            tools: [
                {
                    id: 'nest',
                    label: 'True-Shape Nest',
                    shortcut: 'N',
                    icon: (_jsxs("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("rect", { x: "2", y: "2", width: "5", height: "5", rx: "1" }), _jsx("rect", { x: "9", y: "2", width: "5", height: "5", rx: "1" }), _jsx("rect", { x: "2", y: "9", width: "5", height: "5", rx: "1" }), _jsx("rect", { x: "9", y: "9", width: "5", height: "5", rx: "1" })] })),
                    description: 'True-shape nesting optimization for vinyl rolls',
                    maturity: 'stable',
                    engine: 'nest-engine',
                    engineMethod: 'optimizeNest',
                },
                {
                    id: 'tiling',
                    label: 'Tiling & Paneling',
                    shortcut: 'L',
                    icon: (_jsxs("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("rect", { x: "2", y: "2", width: "4", height: "4" }), _jsx("rect", { x: "6", y: "2", width: "4", height: "4" }), _jsx("rect", { x: "10", y: "2", width: "4", height: "4" }), _jsx("rect", { x: "2", y: "6", width: "4", height: "4" }), _jsx("rect", { x: "6", y: "6", width: "4", height: "4" }), _jsx("rect", { x: "10", y: "6", width: "4", height: "4" })] })),
                    description: 'Tile patterns and panels for oversized vinyl jobs',
                    maturity: 'beta',
                    engine: 'nest-engine',
                    engineMethod: 'generateTiles',
                },
            ],
        },
    ];
}
export function getPrintSyncToolGroups() {
    return [
        {
            id: 'selection',
            name: 'Selection',
            tools: [
                {
                    id: 'select',
                    label: 'Select',
                    shortcut: 'V',
                    icon: (_jsx("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M3 3l10 10M13 3l-10 10" }) })),
                    description: 'Select and move objects',
                    maturity: 'stable',
                },
                {
                    id: 'pan',
                    label: 'Pan',
                    shortcut: 'H',
                    icon: (_jsxs("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M8 2v4M8 10v4M2 8h4M10 8h4" }), _jsx("circle", { cx: "8", cy: "8", r: "2" })] })),
                    description: 'Pan the canvas',
                    maturity: 'stable',
                },
            ],
        },
        {
            id: 'measurement',
            name: 'Measurement',
            tools: [
                {
                    id: 'measure',
                    label: 'Measure',
                    shortcut: 'M',
                    icon: (_jsxs("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M2 8h12" }), _jsx("path", { d: "M2 5v3M14 5v3" }), _jsx("path", { d: "M5 8v3M11 8v3" })] })),
                    description: 'Measure distances',
                    maturity: 'stable',
                },
                {
                    id: 'eyedropper',
                    label: 'Eyedropper',
                    shortcut: 'I',
                    icon: (_jsxs("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M10 2l4 4-6 6-4-4 6-6z" }), _jsx("path", { d: "M4 12l-2 2" })] })),
                    description: 'Sample colors',
                    maturity: 'stable',
                    engine: 'titancolor',
                    engineMethod: 'sampleColor',
                },
            ],
        },
        {
            id: 'rip',
            name: 'RIP',
            tools: [
                {
                    id: 'process',
                    label: 'Process',
                    shortcut: 'R',
                    icon: (_jsx("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M2 8h2l2-4 2 8 2-8 2 4h2" }) })),
                    description: 'Process RIP job',
                    maturity: 'stable',
                    engine: 'titan-rip',
                    engineMethod: 'processJob',
                },
                {
                    id: 'preview',
                    label: 'Preview',
                    shortcut: 'P',
                    icon: (_jsxs("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("rect", { x: "2", y: "3", width: "12", height: "10", rx: "2" }), _jsx("circle", { cx: "8", cy: "8", r: "2" })] })),
                    description: 'Soft-proof preview',
                    maturity: 'stable',
                    engine: 'titancolor',
                    engineMethod: 'softProof',
                },
            ],
        },
        {
            id: 'calibration',
            name: 'Calibration',
            tools: [
                {
                    id: 'color-cal',
                    label: 'Color Cal',
                    shortcut: 'C',
                    icon: (_jsxs("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("circle", { cx: "8", cy: "8", r: "5" }), _jsx("circle", { cx: "8", cy: "8", r: "3" }), _jsx("circle", { cx: "8", cy: "8", r: "1", fill: "currentColor" })] })),
                    description: 'Color calibration',
                    maturity: 'beta',
                    engine: 'titancolor',
                    engineMethod: 'calibrate',
                },
                {
                    id: 'printer-cal',
                    label: 'Printer Cal',
                    shortcut: 'K',
                    icon: (_jsxs("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("rect", { x: "2", y: "4", width: "12", height: "8", rx: "1" }), _jsx("path", { d: "M4 4V2h8v2" }), _jsx("circle", { cx: "5", cy: "8", r: "1", fill: "currentColor" }), _jsx("circle", { cx: "11", cy: "8", r: "1", fill: "currentColor" })] })),
                    description: 'Printer calibration',
                    maturity: 'stable',
                    engine: 'titandaemon',
                    engineMethod: 'calibratePrinter',
                },
            ],
        },
    ];
}
export const TouchToolButton = ({ icon: Icon, label, isActive = false, onClick, className = '', }) => {
    return (_jsx("button", { type: "button", onClick: onClick, "aria-label": label, title: label, className: `min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-150 active:scale-95 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 cursor-pointer ${isActive
            ? 'bg-emerald-500 text-slate-950 font-bold shadow-lg shadow-emerald-500/20'
            : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700/80 hover:text-white border border-slate-700/50'} ${className}`, children: typeof Icon === 'function' ? (_jsx(Icon, { className: "w-5 h-5 stroke-[2.2]" })) : React.isValidElement(Icon) ? (Icon) : null }));
};
//# sourceMappingURL=LeftToolbar.js.map