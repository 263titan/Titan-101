import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState, useCallback } from 'react';
import './PlotSyncShell.css';
import { MenuBar, getDefaultTitanMenus } from './MenuBar.js';
import { LeftToolbar, getPlotSyncToolGroups } from './LeftToolbar.js';
import { RightDocker, } from './RightDocker.js';
export function PlotSyncShell({ workspace = 'studio', children, className = '', header, documentTabs, quickActions, propertyBar, footer, statusBar, onMenuAction, toolGroups: suppliedToolGroups, additionalDockerTabs = [], dockerTabs: suppliedDockerTabs, activeToolId: controlledToolId, onToolSelect, }) {
    const [localActiveToolId, setLocalActiveToolId] = useState('pick');
    const [activeDockerTab, setActiveDockerTab] = useState('properties');
    const activeToolId = controlledToolId ?? localActiveToolId;
    const handleToolSelect = useCallback((toolId) => {
        setLocalActiveToolId(toolId);
        if (onToolSelect)
            onToolSelect(toolId);
    }, [onToolSelect]);
    const handleDockerTabChange = useCallback((tabId) => {
        setActiveDockerTab(tabId);
    }, []);
    // Vector-design and production tools share one continuous workspace.
    const toolGroups = suppliedToolGroups ?? getPlotSyncToolGroups();
    // A host must provide live dockers. The shared shell only appends explicitly
    // supplied tabs and never creates display-only placeholder panels.
    const dockerTabs = suppliedDockerTabs ?? additionalDockerTabs;
    return (_jsxs("div", { className: `titan-plotsync-shell ${className}`, children: [header ?? _jsx(MenuBar, { menus: getDefaultTitanMenus(), onMenuAction: onMenuAction }), quickActions, propertyBar, documentTabs, _jsxs("div", { className: "titan-plotsync-main", children: [_jsx(LeftToolbar, { groups: toolGroups, activeToolId: activeToolId, onToolSelect: handleToolSelect, orientation: "vertical" }), _jsx("div", { className: "titan-plotsync-canvas", children: children }), _jsx(RightDocker, { tabs: dockerTabs, defaultTab: activeDockerTab, onTabChange: handleDockerTabChange })] }), footer, statusBar] }));
}
//# sourceMappingURL=PlotSyncShell.js.map