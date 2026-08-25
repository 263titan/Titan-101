import React from 'react';
import './ContextualRibbon.css';
export interface RibbonSection {
    id: string;
    title: string;
    content: React.ReactNode;
    visible?: boolean;
}
export interface RibbonAction {
    id: string;
    label: string;
    icon?: React.ReactNode;
    disabled?: boolean;
    primary?: boolean;
    onClick: () => void;
}
export interface ContextualRibbonProps {
    sections: RibbonSection[];
    actions?: RibbonAction[];
    className?: string;
    onSectionToggle?: (sectionId: string) => void;
}
export declare function ContextualRibbon({ sections, actions, className, onSectionToggle, }: ContextualRibbonProps): React.JSX.Element;
export interface ToolParameterProps {
    label: string;
    value: number | string;
    min?: number;
    max?: number;
    step?: number;
    unit?: string;
    onChange: (value: number | string) => void;
    type?: 'number' | 'slider' | 'select';
    options?: {
        value: string;
        label: string;
    }[];
}
export declare function ToolParameter({ label, value, min, max, step, unit, onChange, type, options, }: ToolParameterProps): React.JSX.Element;
export interface PresetSelectorProps {
    label: string;
    presets: {
        id: string;
        name: string;
        icon?: React.ReactNode;
    }[];
    selected: string;
    onSelect: (presetId: string) => void;
}
export declare function PresetSelector({ label, presets, selected, onSelect }: PresetSelectorProps): React.JSX.Element;
export interface TransformControlProps {
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
    scaleX?: number;
    scaleY?: number;
    onChange: (field: string, value: number) => void;
    onLockAspect?: (locked: boolean) => void;
}
export declare function TransformControl({ x, y, width, height, rotation, scaleX, scaleY, onChange, onLockAspect, }: TransformControlProps): React.JSX.Element;
export interface LayerTargetProps {
    layers: {
        id: string;
        name: string;
        color: string;
        visible: boolean;
    }[];
    selected: string;
    onSelect: (layerId: string) => void;
    onToggleVisibility?: (layerId: string) => void;
}
export declare function LayerTarget({ layers, selected, onSelect, onToggleVisibility }: LayerTargetProps): React.JSX.Element;
//# sourceMappingURL=ContextualRibbon.d.ts.map