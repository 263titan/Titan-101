import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { forwardRef, useId } from 'react';
export const TextInput = forwardRef(({ label, error, hint, icon, iconRight, inputSize = 'md', className = '', id: idProp, ...rest }, ref) => {
    const autoId = useId();
    const id = idProp ?? autoId;
    const sizeClass = inputSize === 'sm' ? 'h-7 text-[12px] px-2.5'
        : inputSize === 'lg' ? 'h-10 text-[14px] px-4'
            : 'h-8 text-[13px] px-3';
    return (_jsxs("div", { className: "flex flex-col gap-1", children: [label && (_jsx("label", { htmlFor: id, className: "text-[12px] font-medium text-[var(--titan-text)]", children: label })), _jsxs("div", { className: "relative flex items-center", children: [icon && (_jsx("span", { className: "absolute left-2.5 flex items-center text-[var(--titan-text-muted)] pointer-events-none", children: icon })), _jsx("input", { ref: ref, id: id, className: [
                            'w-full rounded-md border bg-[var(--titan-bg)] text-[var(--titan-text)]',
                            'placeholder:text-[var(--titan-text-subtle)]',
                            'focus:outline-none focus:ring-2 focus:ring-[var(--titan-brand)] focus:border-transparent',
                            'transition-colors duration-150',
                            'disabled:opacity-50 disabled:cursor-not-allowed',
                            error ? 'border-[var(--titan-error)]' : 'border-[var(--titan-border)]',
                            sizeClass,
                            icon ? 'pl-8' : '',
                            iconRight ? 'pr-8' : '',
                            className,
                        ].join(' '), "aria-invalid": !!error, "aria-describedby": error ? `${id}-error` : hint ? `${id}-hint` : undefined, ...rest }), iconRight && (_jsx("span", { className: "absolute right-2.5 flex items-center text-[var(--titan-text-muted)] pointer-events-none", children: iconRight }))] }), error && _jsx("p", { id: `${id}-error`, className: "text-[11px] text-[var(--titan-error)]", children: error }), !error && hint && _jsx("p", { id: `${id}-hint`, className: "text-[11px] text-[var(--titan-text-muted)]", children: hint })] }));
});
TextInput.displayName = 'TextInput';
export const Select = forwardRef(({ options, label, error, hint, placeholder, className = '', id: idProp, ...rest }, ref) => {
    const autoId = useId();
    const id = idProp ?? autoId;
    return (_jsxs("div", { className: "flex flex-col gap-1", children: [label && (_jsx("label", { htmlFor: id, className: "text-[12px] font-medium text-[var(--titan-text)]", children: label })), _jsxs("select", { ref: ref, id: id, className: [
                    'h-8 px-3 rounded-md border bg-[var(--titan-bg)] text-[13px] text-[var(--titan-text)]',
                    'focus:outline-none focus:ring-2 focus:ring-[var(--titan-brand)] focus:border-transparent',
                    'disabled:opacity-50 disabled:cursor-not-allowed appearance-none cursor-pointer',
                    error ? 'border-[var(--titan-error)]' : 'border-[var(--titan-border)]',
                    className,
                ].join(' '), ...rest, children: [placeholder && _jsx("option", { value: "", disabled: true, children: placeholder }), options.map(opt => (_jsx("option", { value: opt.value, disabled: opt.disabled, children: opt.label }, opt.value)))] }), error && _jsx("p", { className: "text-[11px] text-[var(--titan-error)]", children: error }), !error && hint && _jsx("p", { className: "text-[11px] text-[var(--titan-text-muted)]", children: hint })] }));
});
Select.displayName = 'Select';
export const Checkbox = forwardRef(({ label, description, className = '', id: idProp, ...rest }, ref) => {
    const autoId = useId();
    const id = idProp ?? autoId;
    return (_jsxs("label", { htmlFor: id, className: `flex items-start gap-2.5 cursor-pointer group ${className}`, children: [_jsx("input", { ref: ref, id: id, type: "checkbox", className: [
                    'mt-0.5 w-4 h-4 rounded border border-[var(--titan-border)] bg-[var(--titan-bg)]',
                    'checked:bg-[var(--titan-brand)] checked:border-[var(--titan-brand)]',
                    'focus:outline-none focus:ring-2 focus:ring-[var(--titan-brand)] focus:ring-offset-1',
                    'disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
                    'transition-colors duration-150',
                ].join(' '), ...rest }), _jsxs("div", { className: "flex flex-col", children: [_jsx("span", { className: "text-[13px] text-[var(--titan-text)] leading-tight", children: label }), description && _jsx("span", { className: "text-[11px] text-[var(--titan-text-muted)] mt-0.5", children: description })] })] }));
});
Checkbox.displayName = 'Checkbox';
export const Toggle = forwardRef(({ label, description, size = 'md', className = '', id: idProp, ...rest }, ref) => {
    const autoId = useId();
    const id = idProp ?? autoId;
    const trackClass = size === 'sm' ? 'w-7 h-4' : 'w-9 h-5';
    const thumbClass = size === 'sm' ? 'w-3 h-3 top-0.5 left-0.5 peer-checked:translate-x-3' : 'w-4 h-4 top-0.5 left-0.5 peer-checked:translate-x-4';
    return (_jsxs("label", { htmlFor: id, className: `flex items-center gap-2.5 cursor-pointer ${className}`, children: [_jsxs("div", { className: "relative flex-shrink-0", children: [_jsx("input", { ref: ref, id: id, type: "checkbox", className: "sr-only peer", ...rest }), _jsx("div", { className: [
                            trackClass,
                            'rounded-full bg-[var(--titan-border-strong)]',
                            'peer-checked:bg-[var(--titan-brand)]',
                            'peer-disabled:opacity-50',
                            'transition-colors duration-200',
                        ].join(' ') }), _jsx("div", { className: [
                            thumbClass,
                            'absolute rounded-full bg-white shadow',
                            'transition-transform duration-200',
                        ].join(' ') })] }), _jsxs("div", { className: "flex flex-col", children: [_jsx("span", { className: "text-[13px] text-[var(--titan-text)] leading-tight", children: label }), description && _jsx("span", { className: "text-[11px] text-[var(--titan-text-muted)] mt-0.5", children: description })] })] }));
});
Toggle.displayName = 'Toggle';
export const Slider = forwardRef(({ label, showValue = true, valueFormatter, value, className = '', ...rest }, ref) => {
    const display = value !== undefined
        ? (valueFormatter ? valueFormatter(Number(value)) : String(value))
        : '';
    return (_jsxs("div", { className: `flex flex-col gap-1.5 ${className}`, children: [(label || showValue) && (_jsxs("div", { className: "flex justify-between items-center", children: [label && _jsx("span", { className: "text-[12px] font-medium text-[var(--titan-text)]", children: label }), showValue && _jsx("span", { className: "text-[12px] tabular-nums text-[var(--titan-text-muted)]", children: display })] })), _jsx("input", { ref: ref, type: "range", value: value, className: [
                    'w-full h-1.5 rounded-full appearance-none cursor-pointer',
                    'bg-[var(--titan-border)] accent-[var(--titan-brand)]',
                    'disabled:opacity-50 disabled:cursor-not-allowed',
                ].join(' '), ...rest })] }));
});
Slider.displayName = 'Slider';
//# sourceMappingURL=Inputs.js.map