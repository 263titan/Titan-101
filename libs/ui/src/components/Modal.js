import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef } from 'react';
export function Modal({ open, onClose, title, children, footer, width = '480px', className = '' }) {
    const backdropRef = useRef(null);
    useEffect(() => {
        if (!open)
            return;
        const onKey = (e) => { if (e.key === 'Escape')
            onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, onClose]);
    if (!open)
        return null;
    return (_jsx("div", { ref: backdropRef, className: "fixed inset-0 z-[400] flex items-center justify-center bg-black/40 backdrop-blur-sm", onClick: (e) => { if (e.target === backdropRef.current)
            onClose(); }, children: _jsxs("div", { style: { width, maxWidth: '90vw' }, className: `bg-[var(--titan-bg)] rounded-xl border border-[var(--titan-border)] shadow-xl flex flex-col max-h-[85vh] ${className}`, role: "dialog", "aria-modal": "true", "aria-labelledby": title ? 'modal-title' : undefined, children: [title && (_jsxs("div", { className: "flex items-center justify-between px-5 py-3.5 border-b border-[var(--titan-border)]", children: [_jsx("h2", { id: "modal-title", className: "text-[15px] font-semibold text-[var(--titan-text)]", children: title }), _jsx("button", { onClick: onClose, className: "w-7 h-7 flex items-center justify-center rounded-md text-[var(--titan-text-muted)] hover:bg-[var(--titan-bg-raised)] hover:text-[var(--titan-text)]", children: "\u2715" })] })), _jsx("div", { className: "flex-1 overflow-y-auto px-5 py-4", children: children }), footer && (_jsx("div", { className: "px-5 py-3.5 border-t border-[var(--titan-border)] flex justify-end gap-2 flex-shrink-0", children: footer }))] }) }));
}
//# sourceMappingURL=Modal.js.map