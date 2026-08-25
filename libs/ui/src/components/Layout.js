import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
export function AppShell({ sidebar, toolbar, statusBar, children, className = '' }) {
    return (_jsxs("div", { className: `flex flex-col h-screen w-screen overflow-hidden bg-[var(--titan-bg)] text-[var(--titan-text)] ${className}`, style: { fontFamily: '"Inter","Segoe UI",system-ui,sans-serif', fontSize: '13px' }, children: [toolbar && (_jsx("div", { className: "flex-shrink-0 h-10 border-b border-[var(--titan-border)] bg-[var(--titan-bg-raised)] flex items-center", children: toolbar })), _jsxs("div", { className: "flex flex-1 overflow-hidden", children: [sidebar && (_jsx("aside", { className: "flex-shrink-0 border-r border-[var(--titan-border)] overflow-y-auto", children: sidebar })), _jsx("main", { className: "flex-1 overflow-hidden relative", children: children })] }), statusBar && (_jsx("div", { className: "flex-shrink-0 h-6 border-t border-[var(--titan-border)] bg-[var(--titan-bg-raised)] flex items-center px-3", children: statusBar }))] }));
}
export function Sidebar({ width = 220, children, className = '' }) {
    return (_jsx("nav", { style: { width }, className: `h-full bg-[var(--titan-bg-raised)] flex flex-col overflow-hidden ${className}`, children: children }));
}
export function SidebarItem({ icon, label, active = false, badge, onClick, className = '' }) {
    return (_jsxs("button", { onClick: onClick, className: [
            'flex items-center gap-2.5 px-3 py-1.5 w-full text-left rounded-md mx-1 my-0.5',
            'text-[13px] font-medium transition-colors duration-100',
            'focus:outline-none focus:ring-2 focus:ring-[var(--titan-brand)]',
            active
                ? 'bg-[var(--titan-brand-light)] text-[var(--titan-brand)]'
                : 'text-[var(--titan-text-muted)] hover:bg-[var(--titan-bg-overlay)] hover:text-[var(--titan-text)]',
            className,
        ].join(' '), children: [icon && _jsx("span", { className: "w-4 h-4 flex-shrink-0 flex items-center justify-center", children: icon }), _jsx("span", { className: "flex-1 truncate", children: label }), badge !== undefined && (_jsx("span", { className: "bg-[var(--titan-brand)] text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center", children: badge }))] }));
}
export function Toolbar({ left, center, right, className = '' }) {
    return (_jsxs("div", { className: `flex items-center w-full px-2 gap-1 ${className}`, children: [left && _jsx("div", { className: "flex items-center gap-1", children: left }), center && _jsx("div", { className: "flex-1 flex items-center justify-center gap-1", children: center }), right && _jsx("div", { className: "flex items-center gap-1 ml-auto", children: right })] }));
}
export function ToolbarDivider() {
    return _jsx("div", { className: "w-px h-5 bg-[var(--titan-border)] mx-1 flex-shrink-0" });
}
export function Panel({ title, actions, children, className = '', bodyClass = '', collapsible = false, defaultCollapsed = false, }) {
    const [collapsed, setCollapsed] = React.useState(defaultCollapsed);
    return (_jsxs("div", { className: `flex flex-col border border-[var(--titan-border)] rounded-md overflow-hidden ${className}`, children: [title && (_jsxs("div", { className: "flex items-center h-8 px-3 border-b border-[var(--titan-border)] bg-[var(--titan-bg-raised)] flex-shrink-0", children: [collapsible && (_jsx("button", { onClick: () => setCollapsed(c => !c), className: "mr-1.5 text-[var(--titan-text-muted)] hover:text-[var(--titan-text)]", children: _jsx("svg", { width: "12", height: "12", viewBox: "0 0 12 12", fill: "currentColor", children: _jsx("path", { d: collapsed ? 'M4 2l4 4-4 4' : 'M2 4l4 4 4-4', stroke: "currentColor", strokeWidth: "1.5", fill: "none", strokeLinecap: "round" }) }) })), _jsx("span", { className: "text-[12px] font-semibold text-[var(--titan-text)] flex-1 truncate", children: title }), actions && _jsx("div", { className: "flex items-center gap-1 ml-2", children: actions })] })), !collapsed && (_jsx("div", { className: `flex-1 overflow-auto ${bodyClass}`, children: children }))] }));
}
export function SplitPane({ direction = 'horizontal', defaultSplit = 50, minFirst = 80, minSecond = 80, first, second, className = '', }) {
    const [split, setSplit] = React.useState(defaultSplit);
    const containerRef = React.useRef(null);
    const dragging = React.useRef(false);
    const onMouseDown = (e) => {
        e.preventDefault();
        dragging.current = true;
        document.body.style.cursor = direction === 'horizontal' ? 'col-resize' : 'row-resize';
        document.body.style.userSelect = 'none';
    };
    React.useEffect(() => {
        const onMove = (e) => {
            if (!dragging.current || !containerRef.current)
                return;
            const rect = containerRef.current.getBoundingClientRect();
            let pct;
            if (direction === 'horizontal') {
                pct = ((e.clientX - rect.left) / rect.width) * 100;
            }
            else {
                pct = ((e.clientY - rect.top) / rect.height) * 100;
            }
            const total = direction === 'horizontal' ? rect.width : rect.height;
            const minFirstPct = (minFirst / total) * 100;
            const minSecondPct = (minSecond / total) * 100;
            setSplit(Math.min(100 - minSecondPct, Math.max(minFirstPct, pct)));
        };
        const onUp = () => {
            dragging.current = false;
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
    }, [direction, minFirst, minSecond]);
    const isH = direction === 'horizontal';
    return (_jsxs("div", { ref: containerRef, className: `flex ${isH ? 'flex-row' : 'flex-col'} w-full h-full overflow-hidden ${className}`, children: [_jsx("div", { style: { [isH ? 'width' : 'height']: `${split}%` }, className: "overflow-hidden flex-shrink-0", children: first }), _jsx("div", { onMouseDown: onMouseDown, className: [
                    'flex-shrink-0 z-10 select-none',
                    isH
                        ? 'w-1 cursor-col-resize hover:bg-[var(--titan-brand)] bg-[var(--titan-border)]'
                        : 'h-1 cursor-row-resize hover:bg-[var(--titan-brand)] bg-[var(--titan-border)]',
                    'transition-colors duration-100',
                ].join(' ') }), _jsx("div", { className: "flex-1 overflow-hidden min-w-0 min-h-0", children: second })] }));
}
export function Card({ children, className = '', padding = true, hover = false, onClick }) {
    return (_jsx("div", { onClick: onClick, className: [
            'rounded-lg border border-[var(--titan-border)] bg-[var(--titan-bg-raised)]',
            padding ? 'p-4' : '',
            hover ? 'hover:border-[var(--titan-brand)] hover:shadow-sm cursor-pointer transition-all duration-150' : '',
            className,
        ].join(' '), children: children }));
}
//# sourceMappingURL=Layout.js.map