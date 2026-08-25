import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { forwardRef } from 'react';
const variantStyles = {
    primary: 'bg-[var(--titan-brand)] text-white hover:opacity-90 active:opacity-80 border-transparent',
    secondary: 'bg-[var(--titan-bg-raised)] text-[var(--titan-text)] border-[var(--titan-border)] hover:bg-[var(--titan-bg-overlay)]',
    ghost: 'bg-transparent text-[var(--titan-text)] border-transparent hover:bg-[var(--titan-bg-raised)]',
    danger: 'bg-[var(--titan-error)] text-white hover:opacity-90 active:opacity-80 border-transparent',
    success: 'bg-[var(--titan-success)] text-white hover:opacity-90 active:opacity-80 border-transparent',
};
const sizeStyles = {
    xs: 'h-6  px-2   text-[11px] gap-1   rounded',
    sm: 'h-7  px-2.5 text-[12px] gap-1.5 rounded',
    md: 'h-8  px-3   text-[13px] gap-2   rounded-md',
    lg: 'h-10 px-4   text-[14px] gap-2   rounded-md',
};
export const Button = forwardRef(({ variant = 'secondary', size = 'md', loading = false, icon, iconRight, fullWidth = false, children, className = '', disabled, ...rest }, ref) => {
    const isDisabled = disabled || loading;
    return (_jsxs("button", { ref: ref, disabled: isDisabled, className: [
            'inline-flex items-center justify-center font-medium border',
            'transition-all duration-150 select-none cursor-pointer',
            'focus:outline-none focus:ring-2 focus:ring-[var(--titan-brand)] focus:ring-offset-1',
            'disabled:opacity-50 disabled:cursor-not-allowed',
            variantStyles[variant],
            sizeStyles[size],
            fullWidth ? 'w-full' : '',
            className,
        ].join(' '), ...rest, children: [loading ? (_jsx(Spinner, { size: size === 'lg' ? 16 : 12 })) : icon ? (_jsx("span", { className: "shrink-0", children: icon })) : null, children && _jsx("span", { children: children }), !loading && iconRight && _jsx("span", { className: "shrink-0 ml-auto", children: iconRight })] }));
});
Button.displayName = 'Button';
export const IconButton = forwardRef(({ size = 'md', variant = 'ghost', label, children, className = '', ...rest }, ref) => (_jsx("button", { ref: ref, "aria-label": label, title: label, className: [
        'inline-flex items-center justify-center border rounded',
        'transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[var(--titan-brand)]',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        variantStyles[variant],
        size === 'xs' ? 'w-6 h-6'
            : size === 'sm' ? 'w-7 h-7'
                : size === 'lg' ? 'w-10 h-10'
                    : 'w-8 h-8',
        className,
    ].join(' '), ...rest, children: children })));
IconButton.displayName = 'IconButton';
// ── Spinner ───────────────────────────────────────────────────────────────────
function Spinner({ size = 14 }) {
    return (_jsxs("svg", { width: size, height: size, viewBox: "0 0 24 24", className: "animate-spin", fill: "none", stroke: "currentColor", strokeWidth: 2.5, children: [_jsx("circle", { cx: "12", cy: "12", r: "10", strokeOpacity: 0.25 }), _jsx("path", { d: "M12 2a10 10 0 0 1 10 10", strokeLinecap: "round" })] }));
}
//# sourceMappingURL=Button.js.map