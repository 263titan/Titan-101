export declare const colors: {
    readonly brand: {
        readonly 50: '#EFF6FF';
        readonly 100: '#DBEAFE';
        readonly 200: '#BFDBFE';
        readonly 300: '#93C5FD';
        readonly 400: '#60A5FA';
        readonly 500: '#3B82F6';
        readonly 600: '#1A56DB';
        readonly 700: '#1D4ED8';
        readonly 800: '#1E40AF';
        readonly 900: '#1E3A8A';
        readonly 950: '#172554';
    };
    readonly accent: {
        readonly 400: '#22D3EE';
        readonly 500: '#06B6D4';
        readonly 600: '#0891B2';
    };
    readonly gray: {
        readonly 50: '#F9FAFB';
        readonly 100: '#F3F4F6';
        readonly 200: '#E5E7EB';
        readonly 300: '#D1D5DB';
        readonly 400: '#9CA3AF';
        readonly 500: '#6B7280';
        readonly 600: '#4B5563';
        readonly 700: '#374151';
        readonly 800: '#1F2937';
        readonly 900: '#111827';
        readonly 950: '#030712';
    };
    readonly success: {
        readonly light: '#ECFDF5';
        readonly DEFAULT: '#059669';
        readonly dark: '#065F46';
    };
    readonly warning: {
        readonly light: '#FFFBEB';
        readonly DEFAULT: '#D97706';
        readonly dark: '#92400E';
    };
    readonly error: {
        readonly light: '#FEF2F2';
        readonly DEFAULT: '#DC2626';
        readonly dark: '#991B1B';
    };
    readonly info: {
        readonly light: '#EFF6FF';
        readonly DEFAULT: '#1A56DB';
        readonly dark: '#1E3A8A';
    };
    readonly surface: {
        readonly base: '#FFFFFF';
        readonly raised: '#F9FAFB';
        readonly overlay: '#F3F4F6';
        readonly sunken: '#E5E7EB';
        readonly darkBase: '#0D0D1A';
        readonly darkRaised: '#1F2937';
        readonly darkOverlay: '#374151';
    };
};
export declare const typography: {
    readonly fontFamily: {
        readonly sans: '"Inter", "Segoe UI", system-ui, sans-serif';
        readonly mono: '"JetBrains Mono", "Fira Code", "Cascadia Code", monospace';
    };
    readonly fontSize: {
        readonly xs: '11px';
        readonly sm: '12px';
        readonly base: '13px';
        readonly md: '14px';
        readonly lg: '16px';
        readonly xl: '18px';
        readonly '2xl': '22px';
        readonly '3xl': '28px';
    };
    readonly fontWeight: {
        readonly normal: 400;
        readonly medium: 500;
        readonly semibold: 600;
        readonly bold: 700;
    };
    readonly lineHeight: {
        readonly tight: 1.25;
        readonly snug: 1.375;
        readonly normal: 1.5;
        readonly relaxed: 1.625;
    };
    readonly letterSpacing: {
        readonly tight: '-0.01em';
        readonly normal: '0';
        readonly wide: '0.025em';
        readonly wider: '0.05em';
        readonly widest: '0.1em';
    };
};
export declare const spacing: {
    readonly 0: '0px';
    readonly 0.5: '2px';
    readonly 1: '4px';
    readonly 1.5: '6px';
    readonly 2: '8px';
    readonly 2.5: '10px';
    readonly 3: '12px';
    readonly 4: '16px';
    readonly 5: '20px';
    readonly 6: '24px';
    readonly 7: '28px';
    readonly 8: '32px';
    readonly 10: '40px';
    readonly 12: '48px';
    readonly 16: '64px';
    readonly 20: '80px';
    readonly 24: '96px';
};
export declare const borderRadius: {
    readonly none: '0';
    readonly sm: '4px';
    readonly DEFAULT: '6px';
    readonly md: '8px';
    readonly lg: '10px';
    readonly xl: '12px';
    readonly '2xl': '16px';
    readonly full: '9999px';
};
export declare const shadows: {
    readonly none: 'none';
    readonly xs: '0 1px 2px 0 rgba(0,0,0,0.05)';
    readonly sm: '0 1px 3px 0 rgba(0,0,0,0.10), 0 1px 2px -1px rgba(0,0,0,0.10)';
    readonly DEFAULT: '0 4px 6px -1px rgba(0,0,0,0.10), 0 2px 4px -2px rgba(0,0,0,0.10)';
    readonly md: '0 4px 6px -1px rgba(0,0,0,0.10), 0 2px 4px -2px rgba(0,0,0,0.10)';
    readonly lg: '0 10px 15px -3px rgba(0,0,0,0.10), 0 4px 6px -4px rgba(0,0,0,0.10)';
    readonly xl: '0 20px 25px -5px rgba(0,0,0,0.10), 0 8px 10px -6px rgba(0,0,0,0.10)';
    readonly inner: 'inset 0 2px 4px 0 rgba(0,0,0,0.05)';
};
export declare const transitions: {
    readonly duration: {
        readonly fast: '100ms';
        readonly DEFAULT: '150ms';
        readonly slow: '300ms';
    };
    readonly timing: {
        readonly DEFAULT: 'cubic-bezier(0.4,0,0.2,1)';
        readonly in: 'cubic-bezier(0.4,0,1,1)';
        readonly out: 'cubic-bezier(0,0,0.2,1)';
    };
};
export declare const zIndex: {
    readonly base: 0;
    readonly raised: 10;
    readonly dropdown: 100;
    readonly sticky: 200;
    readonly overlay: 300;
    readonly modal: 400;
    readonly popover: 500;
    readonly toast: 600;
};
export declare const typographyVariables: {
    readonly '--titan-font-sans': "\"Inter\", \"Segoe UI\", system-ui, sans-serif";
    readonly '--titan-font-mono': "\"JetBrains Mono\", \"Fira Code\", \"Cascadia Code\", monospace";
    readonly '--titan-text-xs': "11px";
    readonly '--titan-text-sm': "12px";
    readonly '--titan-text-base': "13px";
    readonly '--titan-text-md': "14px";
    readonly '--titan-text-lg': "16px";
    readonly '--titan-text-xl': "18px";
    readonly '--titan-text-2xl': "22px";
    readonly '--titan-text-3xl': "28px";
    readonly '--titan-weight-normal': string;
    readonly '--titan-weight-medium': string;
    readonly '--titan-weight-semibold': string;
    readonly '--titan-weight-bold': string;
    readonly '--titan-leading-tight': string;
    readonly '--titan-leading-snug': string;
    readonly '--titan-leading-normal': string;
    readonly '--titan-leading-relaxed': string;
    readonly '--titan-tracking-tight': "-0.01em";
    readonly '--titan-tracking-normal': "0";
    readonly '--titan-tracking-wide': "0.025em";
    readonly '--titan-tracking-wider': "0.05em";
    readonly '--titan-tracking-widest': "0.1em";
};
export declare const cssVariables: {
    readonly light: {
        readonly '--titan-bg': "#FFFFFF";
        readonly '--titan-bg-raised': "#F9FAFB";
        readonly '--titan-bg-overlay': "#F3F4F6";
        readonly '--titan-text': "#111827";
        readonly '--titan-text-muted': "#6B7280";
        readonly '--titan-text-subtle': "#9CA3AF";
        readonly '--titan-border': "#E5E7EB";
        readonly '--titan-border-strong': "#D1D5DB";
        readonly '--titan-brand': "#1A56DB";
        readonly '--titan-brand-light': "#EFF6FF";
        readonly '--titan-accent': "#06B6D4";
        readonly '--titan-success': "#059669";
        readonly '--titan-warning': "#D97706";
        readonly '--titan-error': "#DC2626";
        readonly '--titan-info': "#1A56DB";
    };
    readonly dark: {
        readonly '--titan-bg': "#0D0D1A";
        readonly '--titan-bg-raised': "#1F2937";
        readonly '--titan-bg-overlay': "#374151";
        readonly '--titan-text': "#F9FAFB";
        readonly '--titan-text-muted': "#9CA3AF";
        readonly '--titan-text-subtle': "#6B7280";
        readonly '--titan-border': "#374151";
        readonly '--titan-border-strong': "#4B5563";
        readonly '--titan-brand': "#60A5FA";
        readonly '--titan-brand-light': "#172554";
        readonly '--titan-accent': "#22D3EE";
        readonly '--titan-success': "#059669";
        readonly '--titan-warning': "#D97706";
        readonly '--titan-error': "#DC2626";
        readonly '--titan-info': "#1A56DB";
    };
};
export type Theme = 'light' | 'dark' | 'system';
//# sourceMappingURL=index.d.ts.map