import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Badge, Progress, StatusDot } from './Feedback.js';
const statusColor = {
    completed: 'green', printing: 'blue', ripping: 'blue',
    cutting: 'blue', queued: 'amber', preflight: 'amber',
    failed: 'red', cancelled: 'gray', draft: 'gray',
};
const priorityBadge = {
    urgent: 'error', high: 'warning', normal: 'default', low: 'default',
};
export function JobCard({ job, selected = false, onClick, onCancel, className = '' }) {
    const isActive = ['queued', 'preflight', 'ripping', 'printing', 'cutting'].includes(job.status);
    const totalCents = job.cost
        ? job.cost.materialCostCents + job.cost.inkCostCents + job.cost.labourCostCents
        : null;
    return (_jsxs("div", { onClick: onClick, className: [
            'flex flex-col gap-2 p-3 rounded-md border transition-all duration-100 cursor-pointer',
            selected
                ? 'border-[var(--titan-brand)] bg-[var(--titan-brand-light)]'
                : 'border-[var(--titan-border)] bg-[var(--titan-bg)] hover:border-[var(--titan-border-strong)]',
            className,
        ].join(' '), children: [_jsxs("div", { className: "flex items-start gap-2", children: [_jsx(StatusDot, { color: statusColor[job.status] ?? 'gray', pulse: isActive }), _jsx("span", { className: "flex-1 text-[13px] font-medium text-[var(--titan-text)] truncate", children: job.title }), job.priority !== 'normal' && (_jsx(Badge, { variant: priorityBadge[job.priority] ?? 'default', children: job.priority }))] }), isActive && job.progressPercent !== undefined && (_jsx(Progress, { value: job.progressPercent, size: "sm", showPercent: true, variant: "default" })), _jsxs("div", { className: "flex items-center justify-between", children: [_jsxs("div", { className: "flex items-center gap-2", children: [_jsx(Badge, { variant: "default", children: job.type }), _jsx("span", { className: "text-[11px] text-[var(--titan-text-muted)] capitalize", children: job.status })] }), _jsxs("div", { className: "flex items-center gap-1.5", children: [totalCents !== null && (_jsxs("span", { className: "text-[11px] tabular-nums text-[var(--titan-text-muted)]", children: ["$", (totalCents / 100).toFixed(2)] })), onCancel && isActive && (_jsx("button", { onClick: (e) => { e.stopPropagation(); onCancel(); }, className: "text-[11px] text-[var(--titan-error)] hover:underline", children: "Cancel" }))] })] })] }));
}
//# sourceMappingURL=JobCard.js.map