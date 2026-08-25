import React from 'react';
import './MenuBar.css';
export interface MenuItem {
    id: string;
    label?: string;
    shortcut?: string;
    disabled?: boolean;
    separator?: boolean;
    action?: () => void;
    children?: MenuItem[];
    badge?: string;
}
export interface MenuBarProps {
    menus: Record<string, MenuItem[]>;
    className?: string;
    onMenuAction?: (menuId: string, itemId: string) => void;
}
export declare function MenuBar({ menus, className, onMenuAction }: MenuBarProps): React.JSX.Element;
export declare function getDefaultTitanMenus(): Record<string, MenuItem[]>;
//# sourceMappingURL=MenuBar.d.ts.map