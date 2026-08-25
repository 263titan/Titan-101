import React from 'react';
export type BadgeVariant = 'default' | 'success' | 'warning' | 'error' | 'info' | 'purple';
export interface BadgeProps {
    variant?: BadgeVariant;
    children: React.ReactNode;
    className?: string;
    dot?: boolean;
}
export declare function Badge({ variant, children, className, dot }: BadgeProps): React.JSX.Element;
export type AlertVariant = 'info' | 'success' | 'warning' | 'error';
export interface AlertProps {
    variant?: AlertVariant;
    title?: string;
    children: React.ReactNode;
    onDismiss?: () => void;
    className?: string;
}
export declare function Alert({ variant, title, children, onDismiss, className }: AlertProps): React.JSX.Element;
export interface ProgressProps {
    value: number;
    label?: string;
    showPercent?: boolean;
    variant?: 'default' | 'success' | 'warning' | 'error';
    size?: 'sm' | 'md' | 'lg';
    indeterminate?: boolean;
    className?: string;
}
export declare function Progress({ value, label, showPercent, variant, size, indeterminate, className, }: ProgressProps): React.JSX.Element;
export interface SpinnerProps {
    size?: number;
    color?: string;
    label?: string;
}
export declare function Spinner({ size, color, label }: SpinnerProps): React.JSX.Element;
export interface SkeletonProps {
    width?: string | number;
    height?: string | number;
    rounded?: boolean;
    className?: string;
}
export declare function Skeleton({ width, height, rounded, className }: SkeletonProps): React.JSX.Element;
export type ToastType = 'info' | 'success' | 'warning' | 'error';
export interface Toast {
    id: string;
    type: ToastType;
    title?: string;
    message: string;
    duration?: number;
}
interface ToastContextValue {
    toasts: Toast[];
    show: (t: Omit<Toast, 'id'>) => string;
    dismiss: (id: string) => void;
    info: (message: string, title?: string) => string;
    success: (message: string, title?: string) => string;
    warning: (message: string, title?: string) => string;
    error: (message: string, title?: string) => string;
}
export declare function ToastProvider({ children }: {
    children: React.ReactNode;
}): React.JSX.Element;
export declare function useToast(): ToastContextValue;
export type StatusColor = 'green' | 'amber' | 'red' | 'gray' | 'blue';
export interface StatusDotProps {
    color?: StatusColor;
    pulse?: boolean;
    label?: string;
    size?: 'sm' | 'md';
    className?: string;
}
export declare function StatusDot({ color, pulse, label, size, className }: StatusDotProps): React.JSX.Element;
export {};
//# sourceMappingURL=Feedback.d.ts.map