import React from 'react';
import { type Theme } from '../tokens/index.js';
import './Typography.css';
interface ThemeContextValue {
    theme: Theme;
    resolved: 'light' | 'dark';
    setTheme: (t: Theme) => void;
    toggle: () => void;
}
export interface ThemeProviderProps {
    children: React.ReactNode;
    defaultTheme?: Theme;
    storageKey?: string;
}
export declare function ThemeProvider({ children, defaultTheme, storageKey, }: ThemeProviderProps): React.JSX.Element;
export declare function useTheme(): ThemeContextValue;
export {};
//# sourceMappingURL=ThemeProvider.d.ts.map