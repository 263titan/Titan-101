import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState, useCallback } from 'react';
import './PrintSyncShell.css';
import { MenuBar, getDefaultTitanMenus } from './MenuBar.js';
import { ContextualRibbon } from './ContextualRibbon.js';
import { LeftToolbar, getPrintSyncToolGroups } from './LeftToolbar.js';
import { RightDocker, ColorDocker, PropertiesInspector } from './RightDocker.js';
import { BottomPanel, SpoolerQueue, } from './BottomPanel.js';
import { DefaultStatusBar } from './StatusBar.js';
export function PrintSyncShell({ workspace, children, className = '', onWorkspaceChange, onMenuAction, onToolSelect, }) {
    const [activeToolId, setActiveToolId] = useState('select');
    const [activeDockerTab, setActiveDockerTab] = useState('color');
    const handleToolSelect = useCallback((toolId) => {
        setActiveToolId(toolId);
        if (onToolSelect)
            onToolSelect(toolId);
    }, [onToolSelect]);
    const handleDockerTabChange = useCallback((tabId) => {
        setActiveDockerTab(tabId);
    }, []);
    // Get workspace-specific tool groups
    const toolGroups = getPrintSyncToolGroups();
    // Get workspace-specific ribbon sections
    const ribbonSections = getWorkspaceRibbonSections(workspace);
    // Get workspace-specific docker tabs
    const dockerTabs = getWorkspaceDockerTabs(workspace);
    // Get workspace-specific ribbon actions
    const ribbonActions = getWorkspaceRibbonActions(workspace);
    const workspaceName = getWorkspaceDisplayName(workspace);
    return (_jsxs("div", { className: `titan-printsync-shell ${className}`, children: [_jsx(MenuBar, { menus: getDefaultTitanMenus(), onMenuAction: onMenuAction }), _jsx(ContextualRibbon, { sections: ribbonSections, actions: ribbonActions }), _jsxs("div", { className: "titan-printsync-main", children: [_jsx(LeftToolbar, { groups: toolGroups, activeToolId: activeToolId, onToolSelect: handleToolSelect, orientation: "vertical" }), _jsxs("div", { className: "titan-printsync-canvas", children: [_jsx("div", { className: "titan-printsync-workspace-badge", children: workspaceName }), children] }), _jsx(RightDocker, { tabs: dockerTabs, defaultTab: activeDockerTab, onTabChange: handleDockerTabChange })] }), _jsx(BottomPanel, { children: _jsx(SpoolerQueue, { jobs: [] }) }), _jsx(DefaultStatusBar, { cursorX: 0, cursorY: 0, selectionCount: 0, iccProfile: "US Web Coated (SWOP) v2", iccCertified: true, bufferUsed: 1024, bufferTotal: 4096, cacheHitRate: 92.3, licenseStatus: "active", licenseTier: "Professional", zoom: 1, activeTool: "Select", toolShortcut: "V", toolEngine: "titan-rip" })] }));
}
// ─────────────────────────────────────────────────────────────────────────────
// Workspace-Specific Configurations
// ─────────────────────────────────────────────────────────────────────────────
function getWorkspaceDisplayName(workspace) {
    const names = {
        dtf: 'DTF (Direct-to-Film)',
        'uv-flatbed': 'UV Flatbed',
        'eco-solvent': 'Eco-Solvent',
        sublimation: 'Sublimation',
        latex: 'Latex',
        aqueous: 'Aqueous',
        'hard-solvent': 'Hard Solvent',
        dtg: 'DTG (Direct-to-Garment)',
    };
    return names[workspace];
}
function getWorkspaceRibbonSections(workspace) {
    const baseSections = [
        {
            id: 'transform',
            title: 'Transform',
            content: (_jsx("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Transform controls" }) })),
        },
    ];
    const workspaceSections = {
        dtf: [
            ...baseSections,
            {
                id: 'underbase',
                title: 'Underbase',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Choke: 2px" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Mode: Solid" })] })),
            },
            {
                id: 'powder',
                title: 'Powder',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Shake: Auto" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Cure: 15s" })] })),
            },
        ],
        'uv-flatbed': [
            ...baseSections,
            {
                id: 'emboss',
                title: 'Emboss',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Depth: 0.5mm" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Resolution: 1440dpi" })] })),
            },
            {
                id: 'varnish',
                title: 'Varnish',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Gloss: High" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Passes: 2" })] })),
            },
        ],
        'eco-solvent': [
            ...baseSections,
            {
                id: 'heaters',
                title: 'Heaters',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Pre: 45\u00B0C" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Print: 50\u00B0C" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Post: 55\u00B0C" })] })),
            },
            {
                id: 'tiling',
                title: 'Tiling',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Overlap: 10mm" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Bleed: 5mm" })] })),
            },
        ],
        sublimation: [
            ...baseSections,
            {
                id: 'transfer',
                title: 'Transfer',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Temp: 200\u00B0C" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Time: 60s" })] })),
            },
            {
                id: 'shrinkage',
                title: 'Shrinkage',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "X: 2%" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Y: 2%" })] })),
            },
        ],
        latex: [
            ...baseSections,
            {
                id: 'curing',
                title: 'Curing',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Temp: 100\u00B0C" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Zone: 3-pass" })] })),
            },
            {
                id: 'optimizer',
                title: 'Optimizer',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Volume: 80%" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Scratch: On" })] })),
            },
        ],
        aqueous: [
            ...baseSections,
            {
                id: 'paper',
                title: 'Paper',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Type: Fine Art" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Texture: Canvas" })] })),
            },
            {
                id: 'black',
                title: 'Black Ink',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Mode: Photo Black" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Bronze: On" })] })),
            },
        ],
        'hard-solvent': [
            ...baseSections,
            {
                id: 'safety',
                title: 'Safety',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Vent: Auto" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Outgas: 30m" })] })),
            },
            {
                id: 'bleed',
                title: 'Bleed',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Limit: 300%" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Drop: Large" })] })),
            },
        ],
        dtg: [
            ...baseSections,
            {
                id: 'garment',
                title: 'Garment',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Color: Dark" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Platen: Standard" })] })),
            },
            {
                id: 'pretreat',
                title: 'Pretreat',
                content: (_jsxs("div", { style: { display: 'flex', gap: '16px', alignItems: 'center' }, children: [_jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Density: 25g/sqft" }), _jsx("span", { style: { fontSize: '12px', color: '#888' }, children: "Underbase: 2x" })] })),
            },
        ],
    };
    return workspaceSections[workspace];
}
function getWorkspaceDockerTabs(workspace) {
    const baseTabs = [
        {
            id: 'color',
            label: 'Color',
            content: (_jsx(ColorDocker, { mediaProfile: "cmyk", renderingIntent: "relative", inkLimits: { c: 100, m: 100, y: 100, k: 100, total: 350 }, softProofEnabled: true, gamutWarningEnabled: false, onProfileChange: () => { }, onIntentChange: () => { }, onInkLimitChange: () => { }, onSoftProofToggle: () => { }, onGamutWarningToggle: () => { } })),
        },
        {
            id: 'properties',
            label: 'Properties',
            content: _jsx(PropertiesInspector, { object: undefined, onChange: () => { } }),
        },
    ];
    const workspaceTabs = {
        dtf: [
            ...baseTabs,
            {
                id: 'white-ink',
                label: 'White Ink',
                content: _jsx("div", { style: { padding: '12px', color: '#888' }, children: "White ink controls" }),
            },
        ],
        'uv-flatbed': [
            ...baseTabs,
            {
                id: 'layers',
                label: 'Layers',
                content: _jsx("div", { style: { padding: '12px', color: '#888' }, children: "UV layer stack" }),
            },
        ],
        'eco-solvent': [
            ...baseTabs,
            {
                id: 'media',
                label: 'Media',
                content: _jsx("div", { style: { padding: '12px', color: '#888' }, children: "Media presets" }),
            },
        ],
        sublimation: [
            ...baseTabs,
            {
                id: 'paper',
                label: 'Paper',
                content: _jsx("div", { style: { padding: '12px', color: '#888' }, children: "Transfer paper profiles" }),
            },
        ],
        latex: [
            ...baseTabs,
            {
                id: 'curing',
                label: 'Curing',
                content: _jsx("div", { style: { padding: '12px', color: '#888' }, children: "Thermal curing controls" }),
            },
        ],
        aqueous: [
            ...baseTabs,
            {
                id: 'profile',
                label: 'Profile',
                content: _jsx("div", { style: { padding: '12px', color: '#888' }, children: "Fine art profiles" }),
            },
        ],
        'hard-solvent': [
            ...baseTabs,
            {
                id: 'safety',
                label: 'Safety',
                content: _jsx("div", { style: { padding: '12px', color: '#888' }, children: "Safety limits" }),
            },
        ],
        dtg: [
            ...baseTabs,
            {
                id: 'garment',
                label: 'Garment',
                content: _jsx("div", { style: { padding: '12px', color: '#888' }, children: "Garment settings" }),
            },
        ],
    };
    return workspaceTabs[workspace];
}
function getWorkspaceRibbonActions(workspace) {
    const baseActions = [
        {
            id: 'undo',
            label: 'Undo',
            onClick: () => console.log('Undo'),
        },
        {
            id: 'redo',
            label: 'Redo',
            onClick: () => console.log('Redo'),
        },
    ];
    const workspaceActions = {
        dtf: [
            ...baseActions,
            {
                id: 'mirror',
                label: 'Mirror',
                onClick: () => console.log('Mirror'),
            },
            {
                id: 'process',
                label: 'Process',
                primary: true,
                onClick: () => console.log('Process'),
            },
        ],
        'uv-flatbed': [
            ...baseActions,
            {
                id: 'emboss',
                label: 'Emboss',
                onClick: () => console.log('Emboss'),
            },
            {
                id: 'print',
                label: 'Print',
                primary: true,
                onClick: () => console.log('Print'),
            },
        ],
        'eco-solvent': [
            ...baseActions,
            {
                id: 'tile',
                label: 'Tile',
                onClick: () => console.log('Tile'),
            },
            {
                id: 'print',
                label: 'Print',
                primary: true,
                onClick: () => console.log('Print'),
            },
        ],
        sublimation: [
            ...baseActions,
            {
                id: 'flip',
                label: 'Flip',
                onClick: () => console.log('Flip'),
            },
            {
                id: 'transfer',
                label: 'Transfer',
                primary: true,
                onClick: () => console.log('Transfer'),
            },
        ],
        latex: [
            ...baseActions,
            {
                id: 'double-sided',
                label: 'Double-Sided',
                onClick: () => console.log('Double-Sided'),
            },
            {
                id: 'print',
                label: 'Print',
                primary: true,
                onClick: () => console.log('Print'),
            },
        ],
        aqueous: [
            ...baseActions,
            {
                id: 'profile',
                label: 'Profile',
                onClick: () => console.log('Profile'),
            },
            {
                id: 'print',
                label: 'Print',
                primary: true,
                onClick: () => console.log('Print'),
            },
        ],
        'hard-solvent': [
            ...baseActions,
            {
                id: 'vent',
                label: 'Vent',
                onClick: () => console.log('Vent'),
            },
            {
                id: 'print',
                label: 'Print',
                primary: true,
                onClick: () => console.log('Print'),
            },
        ],
        dtg: [
            ...baseActions,
            {
                id: 'pretreat',
                label: 'Pretreat',
                onClick: () => console.log('Pretreat'),
            },
            {
                id: 'print',
                label: 'Print',
                primary: true,
                onClick: () => console.log('Print'),
            },
        ],
    };
    return workspaceActions[workspace];
}
//# sourceMappingURL=PrintSyncShell.js.map