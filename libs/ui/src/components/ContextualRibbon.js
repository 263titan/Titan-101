import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState, useCallback } from 'react';
import './ContextualRibbon.css';
export function ContextualRibbon({ sections = [], actions = [], className = '', onSectionToggle, }) {
    const [activeSection, setActiveSection] = useState(null);
    const handleSectionClick = useCallback((sectionId) => {
        const newActive = activeSection === sectionId ? null : sectionId;
        setActiveSection(newActive);
        if (onSectionToggle) {
            onSectionToggle(sectionId);
        }
    }, [activeSection, onSectionToggle]);
    const visibleSections = sections.filter((s) => s.visible !== false);
    return (_jsxs("div", { className: `titan-contextual-ribbon ${className}`, children: [_jsx("div", { className: "titan-ribbon-sections", children: visibleSections.map((section) => (_jsx(RibbonSectionTab, { section: section, isActive: activeSection === section.id, onClick: () => handleSectionClick(section.id) }, section.id))) }), activeSection && (_jsx("div", { className: "titan-ribbon-content", children: visibleSections.find((s) => s.id === activeSection)?.content })), actions.length > 0 && (_jsx("div", { className: "titan-ribbon-actions", children: actions.map((action) => (_jsx(RibbonActionButton, { action: action }, action.id))) }))] }));
}
function RibbonSectionTab({ section, isActive, onClick, }) {
    return (_jsxs("button", { className: `titan-ribbon-tab${isActive ? ' active' : ''}`, onClick: onClick, children: [_jsx("span", { className: "titan-ribbon-tab-title", children: section.title }), _jsx("span", { className: "titan-ribbon-tab-indicator" })] }));
}
function RibbonActionButton({ action }) {
    return (_jsxs("button", { className: `titan-ribbon-action${action.primary ? ' primary' : ''}${action.disabled ? ' disabled' : ''}`, onClick: action.onClick, disabled: action.disabled, title: action.label, children: [action.icon && _jsx("span", { className: "titan-ribbon-action-icon", children: action.icon }), _jsx("span", { className: "titan-ribbon-action-label", children: action.label })] }));
}
export function ToolParameter({ label, value, min, max, step = 1, unit, onChange, type = 'number', options, }) {
    const handleChange = (e) => {
        const newValue = type === 'number' || type === 'slider' ? parseFloat(e.target.value) : e.target.value;
        onChange(newValue);
    };
    return (_jsxs("div", { className: "titan-tool-parameter", children: [_jsx("label", { className: "titan-tool-parameter-label", children: label }), _jsxs("div", { className: "titan-tool-parameter-input-wrapper", children: [type === 'select' && options ? (_jsx("select", { className: "titan-tool-parameter-select", value: value, onChange: handleChange, children: options.map((opt) => (_jsx("option", { value: opt.value, children: opt.label }, opt.value))) })) : type === 'slider' ? (_jsxs(_Fragment, { children: [_jsx("input", { type: "range", className: "titan-tool-parameter-slider", value: value, min: min, max: max, step: step, onChange: handleChange }), _jsx("input", { type: "number", className: "titan-tool-parameter-number", value: value, min: min, max: max, step: step, onChange: handleChange })] })) : (_jsx("input", { type: "number", className: "titan-tool-parameter-number", value: value, min: min, max: max, step: step, onChange: handleChange })), unit && _jsx("span", { className: "titan-tool-parameter-unit", children: unit })] })] }));
}
export function PresetSelector({ label, presets, selected, onSelect }) {
    return (_jsxs("div", { className: "titan-preset-selector", children: [_jsx("label", { className: "titan-preset-label", children: label }), _jsx("div", { className: "titan-preset-grid", children: presets.map((preset) => (_jsxs("button", { className: `titan-preset-item${selected === preset.id ? ' active' : ''}`, onClick: () => onSelect(preset.id), title: preset.name, children: [preset.icon && _jsx("span", { className: "titan-preset-icon", children: preset.icon }), _jsx("span", { className: "titan-preset-name", children: preset.name })] }, preset.id))) })] }));
}
export function TransformControl({ x, y, width, height, rotation, scaleX = 1, scaleY = 1, onChange, onLockAspect, }) {
    const [aspectLocked, setAspectLocked] = useState(true);
    const handleLockAspect = useCallback((locked) => {
        setAspectLocked(locked);
        if (onLockAspect)
            onLockAspect(locked);
    }, [onLockAspect]);
    const handleDimensionChange = useCallback((field, value) => {
        onChange(field, value);
        if (aspectLocked) {
            const aspect = width / height;
            if (field === 'width') {
                onChange('height', value / aspect);
            }
            else {
                onChange('width', value * aspect);
            }
        }
    }, [width, height, aspectLocked, onChange]);
    return (_jsxs("div", { className: "titan-transform-control", children: [_jsxs("div", { className: "titan-transform-row", children: [_jsx(ToolParameter, { label: "X", value: x, onChange: (v) => onChange('x', v) }), _jsx(ToolParameter, { label: "Y", value: y, onChange: (v) => onChange('y', v) })] }), _jsxs("div", { className: "titan-transform-row", children: [_jsx(ToolParameter, { label: "W", value: width, min: 1, onChange: (v) => handleDimensionChange('width', v) }), _jsx(ToolParameter, { label: "H", value: height, min: 1, onChange: (v) => handleDimensionChange('height', v) }), _jsx("button", { className: `titan-aspect-lock${aspectLocked ? ' locked' : ''}`, onClick: () => handleLockAspect(!aspectLocked), title: aspectLocked ? 'Unlock aspect ratio' : 'Lock aspect ratio', children: _jsx("svg", { width: "14", height: "14", viewBox: "0 0 14 14", fill: "none", stroke: "currentColor", strokeWidth: "1.5", children: aspectLocked ? (_jsxs(_Fragment, { children: [_jsx("rect", { x: "2", y: "2", width: "10", height: "10", rx: "1" }), _jsx("path", { d: "M7 2v10M2 7h10" })] })) : (_jsxs(_Fragment, { children: [_jsx("rect", { x: "2", y: "2", width: "10", height: "10", rx: "1" }), _jsx("path", { d: "M7 2v10M2 7h10", strokeDasharray: "2 2" })] })) }) })] }), _jsx("div", { className: "titan-transform-row", children: _jsx(ToolParameter, { label: "Rotation", value: rotation, min: -180, max: 180, unit: "\u00B0", onChange: (v) => onChange('rotation', v) }) })] }));
}
export function LayerTarget({ layers, selected, onSelect, onToggleVisibility }) {
    return (_jsxs("div", { className: "titan-layer-target", children: [_jsx("label", { className: "titan-layer-label", children: "Target Layer" }), _jsx("div", { className: "titan-layer-list", children: layers.map((layer) => (_jsxs("button", { className: `titan-layer-item${selected === layer.id ? ' active' : ''}`, onClick: () => onSelect(layer.id), children: [_jsx("span", { className: "titan-layer-color", style: { background: layer.color } }), _jsx("span", { className: "titan-layer-name", children: layer.name }), onToggleVisibility && (_jsx("button", { className: "titan-layer-visibility", onClick: (e) => {
                                e.stopPropagation();
                                onToggleVisibility(layer.id);
                            }, children: layer.visible ? (_jsxs("svg", { width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.5", children: [_jsx("path", { d: "M1 6s2.5-3 5-3 5 3 5 3-2.5 3-5 3-5-3-5-3z" }), _jsx("circle", { cx: "6", cy: "6", r: "1.5" })] })) : (_jsx("svg", { width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.5", children: _jsx("path", { d: "M1 1l10 10" }) })) }))] }, layer.id))) })] }));
}
//# sourceMappingURL=ContextualRibbon.js.map