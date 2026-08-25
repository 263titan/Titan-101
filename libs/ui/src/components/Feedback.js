import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { createContext, useContext, useState, useCallback } from 'react';
const badgeColors = {
    default: 'bg-[var(--titan-bg-overlay)] text-[var(--titan-text-muted)]',
    success: 'bg-green-50  text-green-700  dark:bg-green-950 dark:text-green-300',
    warning: 'bg-amber-50  text-amber-700  dark:bg-amber-950 dark:text-amber-300',
    error: 'bg-red-50    text-red-700    dark:bg-red-950   dark:text-red-300',
    info: 'bg-blue-50   text-blue-700   dark:bg-blue-950  dark:text-blue-300',
    purple: 'bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300',
};
const dotColors = {
    default: 'bg-gray-400',
    success: 'bg-green-500',
    warning: 'bg-amber-500',
    error: 'bg-red-500',
    info: 'bg-blue-500',
    purple: 'bg-purple-500',
};
export function Badge({ variant = 'default', children, className = '', dot }) {
    return (_jsxs("span", { className: `inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium ${badgeColors[variant]} ${className}`, children: [dot && _jsx("span", { className: `w-1.5 h-1.5 rounded-full flex-shrink-0 ${dotColors[variant]}` }), children] }));
}
const alertStyles = {
    info: { bg: 'bg-blue-50  border-blue-200  text-blue-800', border: 'border-l-4 border-l-blue-500', icon: '🔵' },
    success: { bg: 'bg-green-50 border-green-200 text-green-800', border: 'border-l-4 border-l-green-500', icon: '✅' },
    warning: { bg: 'bg-amber-50 border-amber-200 text-amber-800', border: 'border-l-4 border-l-amber-500', icon: '⚠️' },
    error: { bg: 'bg-red-50   border-red-200   text-red-800', border: 'border-l-4 border-l-red-500', icon: '❌' },
};
export function Alert({ variant = 'info', title, children, onDismiss, className = '' }) {
    const s = alertStyles[variant];
    return (_jsxs("div", { role: "alert", className: `flex gap-3 p-3 rounded-md border ${s.bg} ${s.border} ${className}`, children: [_jsx("span", { className: "text-sm flex-shrink-0", children: s.icon }), _jsxs("div", { className: "flex-1 min-w-0", children: [title && _jsx("p", { className: "text-[13px] font-semibold mb-0.5", children: title }), _jsx("div", { className: "text-[12px] leading-relaxed", children: children })] }), onDismiss && (_jsx("button", { onClick: onDismiss, className: "flex-shrink-0 opacity-60 hover:opacity-100 text-sm leading-none", children: "\u2715" }))] }));
}
const progressColors = {
    default: 'bg-[var(--titan-brand)]',
    success: 'bg-green-500',
    warning: 'bg-amber-500',
    error: 'bg-red-500',
};
export function Progress({ value, label, showPercent = false, variant = 'default', size = 'md', indeterminate = false, className = '', }) {
    const h = size === 'sm' ? 'h-1' : size === 'lg' ? 'h-3' : 'h-2';
    const pct = Math.min(100, Math.max(0, value));
    return (_jsxs("div", { className: `flex flex-col gap-1 ${className}`, children: [(label || showPercent) && (_jsxs("div", { className: "flex justify-between items-center", children: [label && _jsx("span", { className: "text-[12px] text-[var(--titan-text)]", children: label }), showPercent && _jsxs("span", { className: "text-[11px] tabular-nums text-[var(--titan-text-muted)]", children: [pct, "%"] })] })), _jsx("div", { className: `w-full ${h} rounded-full bg-[var(--titan-border)] overflow-hidden`, role: "progressbar", "aria-valuenow": pct, "aria-valuemin": 0, "aria-valuemax": 100, children: indeterminate ? (_jsx("div", { className: `h-full w-1/3 ${progressColors[variant]} rounded-full animate-[slide_1.5s_ease-in-out_infinite]` })) : (_jsx("div", { className: `h-full ${progressColors[variant]} rounded-full transition-all duration-300`, style: { width: `${pct}%` } })) })] }));
}
export function Spinner({ size = 20, color = 'var(--titan-brand)', label = 'Loading…' }) {
    return (_jsxs("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: color, strokeWidth: 2.5, className: "animate-spin", "aria-label": label, role: "status", children: [_jsx("circle", { cx: "12", cy: "12", r: "10", strokeOpacity: 0.2 }), _jsx("path", { d: "M12 2a10 10 0 0 1 10 10", strokeLinecap: "round" })] }));
}
export function Skeleton({ width = '100%', height = 16, rounded = false, className = '' }) {
    return (_jsx("div", { className: `animate-pulse bg-[var(--titan-border)] ${rounded ? 'rounded-full' : 'rounded'} ${className}`, style: { width, height }, "aria-hidden": "true" }));
}
const ToastContext = createContext(null);
export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([]);
    const dismiss = useCallback((id) => {
        setToasts(prev => prev.filter(t => t.id !== id));
    }, []);
    const show = useCallback((t) => {
        const id = Math.random().toString(36).slice(2);
        setToasts(prev => [...prev, { ...t, id }]);
        const duration = t.duration ?? 4000;
        if (duration > 0)
            setTimeout(() => dismiss(id), duration);
        return id;
    }, [dismiss]);
    const info = useCallback((message, title) => show({ type: 'info', message, title }), [show]);
    const success = useCallback((message, title) => show({ type: 'success', message, title }), [show]);
    const warning = useCallback((message, title) => show({ type: 'warning', message, title }), [show]);
    const error = useCallback((message, title) => show({ type: 'error', message, title, duration: 0 }), [show]);
    return (_jsxs(ToastContext.Provider, { value: { toasts, show, dismiss, info, success, warning, error }, children: [children, _jsx(ToastContainer, { toasts: toasts, onDismiss: dismiss })] }));
}
export function useToast() {
    const ctx = useContext(ToastContext);
    if (!ctx)
        throw new Error('useToast must be inside <ToastProvider>');
    return ctx;
}
const toastStyles = {
    info: { bg: 'bg-[var(--titan-bg-raised)] border-blue-500', icon: '🔵' },
    success: { bg: 'bg-[var(--titan-bg-raised)] border-green-500', icon: '✅' },
    warning: { bg: 'bg-[var(--titan-bg-raised)] border-amber-500', icon: '⚠️' },
    error: { bg: 'bg-[var(--titan-bg-raised)] border-red-500', icon: '❌' },
};
function ToastContainer({ toasts, onDismiss }) {
    if (toasts.length === 0)
        return null;
    return (_jsx("div", { className: "fixed bottom-4 right-4 z-[600] flex flex-col gap-2 max-w-xs w-full pointer-events-none", children: toasts.map(t => (_jsxs("div", { className: [
                'pointer-events-auto flex items-start gap-2.5 p-3 rounded-lg border-l-4 shadow-lg',
                toastStyles[t.type].bg,
                'animate-in slide-in-from-right-4 duration-200',
            ].join(' '), role: "alert", children: [_jsx("span", { className: "text-sm flex-shrink-0 mt-0.5", children: toastStyles[t.type].icon }), _jsxs("div", { className: "flex-1 min-w-0", children: [t.title && _jsx("p", { className: "text-[13px] font-semibold text-[var(--titan-text)]", children: t.title }), _jsx("p", { className: "text-[12px] text-[var(--titan-text-muted)] leading-relaxed", children: t.message })] }), _jsx("button", { onClick: () => onDismiss(t.id), className: "flex-shrink-0 text-[var(--titan-text-muted)] hover:text-[var(--titan-text)] text-sm leading-none mt-0.5", children: "\u2715" })] }, t.id))) }));
}
const dotColorMap = {
    green: 'bg-green-500',
    amber: 'bg-amber-400',
    red: 'bg-red-500',
    gray: 'bg-gray-400',
    blue: 'bg-blue-500',
};
export function StatusDot({ color = 'gray', pulse = false, label, size = 'md', className = '' }) {
    const sz = size === 'sm' ? 'w-1.5 h-1.5' : 'w-2 h-2';
    return (_jsxs("span", { className: `inline-flex items-center gap-1.5 ${className}`, children: [_jsx("span", { className: `${sz} rounded-full flex-shrink-0 ${dotColorMap[color]} ${pulse ? 'animate-pulse' : ''}` }), label && _jsx("span", { className: "text-[12px] text-[var(--titan-text-muted)]", children: label })] }));
}
//# sourceMappingURL=Feedback.js.map