import React from 'react';
export interface AppShellProps {
    sidebar?: React.ReactNode;
    toolbar?: React.ReactNode;
    statusBar?: React.ReactNode;
    children: React.ReactNode;
    className?: string;
}
export declare function AppShell({ sidebar, toolbar, statusBar, children, className }: AppShellProps): React.JSX.Element;
export interface SidebarProps {
    width?: number;
    children: React.ReactNode;
    className?: string;
}
export declare function Sidebar({ width, children, className }: SidebarProps): React.JSX.Element;
export interface SidebarItemProps {
    icon?: React.ReactNode;
    label: string;
    active?: boolean;
    badge?: string | number;
    onClick?: () => void;
    className?: string;
}
export declare function SidebarItem({ icon, label, active, badge, onClick, className }: SidebarItemProps): React.JSX.Element;
export interface ToolbarProps {
    left?: React.ReactNode;
    center?: React.ReactNode;
    right?: React.ReactNode;
    className?: string;
}
export declare function Toolbar({ left, center, right, className }: ToolbarProps): React.JSX.Element;
export declare function ToolbarDivider(): React.JSX.Element;
export interface PanelProps {
    title?: string;
    actions?: React.ReactNode;
    children: React.ReactNode;
    className?: string;
    bodyClass?: string;
    collapsible?: boolean;
    defaultCollapsed?: boolean;
}
export declare function Panel({ title, actions, children, className, bodyClass, collapsible, defaultCollapsed, }: PanelProps): React.JSX.Element;
export interface SplitPaneProps {
    direction?: 'horizontal' | 'vertical';
    defaultSplit?: number;
    minFirst?: number;
    minSecond?: number;
    first: React.ReactNode;
    second: React.ReactNode;
    className?: string;
}
export declare function SplitPane({ direction, defaultSplit, minFirst, minSecond, first, second, className, }: SplitPaneProps): React.JSX.Element;
export interface CardProps {
    children: React.ReactNode;
    className?: string;
    padding?: boolean;
    hover?: boolean;
    onClick?: () => void;
}
export declare function Card({ children, className, padding, hover, onClick }: CardProps): React.JSX.Element;
//# sourceMappingURL=Layout.d.ts.map