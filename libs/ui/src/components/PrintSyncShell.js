import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import './PrintSyncShell.css';
import { MenuBar, getDefaultTitanMenus } from './MenuBar.js';
export function PrintSyncShell({ workspace: _workspace = 'rip', children, className = '', header, documentTabs, quickActions, propertyBar, footer, statusBar, onMenuAction, }) {
    return (_jsxs("div", { className: `titan-printsync-shell ${className}`, children: [header ?? _jsx(MenuBar, { menus: getDefaultTitanMenus(), onMenuAction: onMenuAction }), quickActions, propertyBar, documentTabs, _jsx("div", { className: "titan-printsync-main", children: _jsx("div", { className: "titan-printsync-canvas", children: children }) }), footer, statusBar] }));
}
