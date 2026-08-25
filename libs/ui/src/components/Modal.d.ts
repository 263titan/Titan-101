import React from 'react';
export interface ModalProps {
    open: boolean;
    onClose: () => void;
    title?: string;
    children: React.ReactNode;
    footer?: React.ReactNode;
    width?: string;
    className?: string;
}
export declare function Modal({ open, onClose, title, children, footer, width, className }: ModalProps): React.JSX.Element | null;
//# sourceMappingURL=Modal.d.ts.map