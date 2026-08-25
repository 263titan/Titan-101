import { jsx as _jsx } from "react/jsx-runtime";
import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { cssVariables, typographyVariables } from '../tokens/index.js';
import './Typography.css';
const ThemeContext = createContext({
    theme: 'system',
    resolved: 'light',
    setTheme: () => { },
    toggle: () => { },
});
export function ThemeProvider({ children, defaultTheme = 'system', storageKey = 'titan-theme', }) {
    const [theme, _setTheme] = useState(() => {
        if (typeof window !== 'undefined') {
            return localStorage.getItem(storageKey) ?? defaultTheme;
        }
        return defaultTheme;
    });
    const resolved = theme === 'system'
        ? (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : theme;
    useEffect(() => {
        const root = document.documentElement;
        const vars = resolved === 'dark' ? cssVariables.dark : cssVariables.light;
        for (const [key, value] of Object.entries(vars)) {
            root.style.setProperty(key, value);
        }
        // Typography scale is theme-invariant — applied once.
        for (const [key, value] of Object.entries(typographyVariables)) {
            root.style.setProperty(key, value);
        }
        root.setAttribute('data-theme', resolved);
    }, [resolved]);
    const setTheme = useCallback((t) => {
        localStorage.setItem(storageKey, t);
        _setTheme(t);
    }, [storageKey]);
    const toggle = useCallback(() => {
        setTheme(resolved === 'light' ? 'dark' : 'light');
    }, [resolved, setTheme]);
    return (_jsx(ThemeContext.Provider, { value: { theme, resolved, setTheme, toggle }, children: children }));
}
export function useTheme() {
    return useContext(ThemeContext);
}
//# sourceMappingURL=ThemeProvider.js.map