import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
// ─────────────────────────────────────────────────────────────────────────────
// Shared React Error Boundary
// Catches render errors and displays a recovery UI instead of blank screen.
// ─────────────────────────────────────────────────────────────────────────────
import { Component } from 'react';
export class ErrorBoundary extends Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null };
    }
    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }
    componentDidCatch(error, errorInfo) {
        this.props.onError?.(error, errorInfo);
        console.error('[Titan ErrorBoundary]', error.message, errorInfo.componentStack);
    }
    handleReset = () => {
        this.setState({ hasError: false, error: null });
    };
    handleReload = () => {
        window.location.reload();
    };
    render() {
        if (this.state.hasError) {
            const title = this.props.fallbackTitle ?? 'Something went wrong';
            const message = this.props.fallbackMessage ?? this.state.error?.message ?? 'An unexpected error occurred.';
            return (_jsxs("div", { style: {
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    height: '100vh',
                    background: '#0a0b12',
                    color: '#e2e8f0',
                    fontFamily: 'Inter, system-ui, sans-serif',
                    padding: '40px',
                    textAlign: 'center',
                }, children: [_jsx("div", { style: {
                            width: 64,
                            height: 64,
                            borderRadius: '50%',
                            background: 'rgba(239, 68, 68, 0.15)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginBottom: 24,
                            fontSize: 32,
                        }, children: "\u26A0" }), _jsx("h1", { style: { fontSize: 20, fontWeight: 700, margin: '0 0 8px', color: '#f87171' }, children: title }), _jsx("p", { style: { fontSize: 14, color: '#94a3b8', margin: '0 0 24px', maxWidth: 500 }, children: message }), _jsxs("div", { style: { display: 'flex', gap: 12 }, children: [_jsx("button", { onClick: this.handleReset, style: {
                                    padding: '10px 24px',
                                    borderRadius: 8,
                                    border: '1px solid rgba(255,255,255,0.1)',
                                    background: 'rgba(255,255,255,0.05)',
                                    color: '#e2e8f0',
                                    fontSize: 14,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                }, children: "Try Again" }), _jsx("button", { onClick: this.handleReload, style: {
                                    padding: '10px 24px',
                                    borderRadius: 8,
                                    border: 'none',
                                    background: '#1f8a6d',
                                    color: '#fff',
                                    fontSize: 14,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                }, children: "Reload App" })] }), this.state.error?.stack && (_jsxs("details", { style: { marginTop: 24, maxWidth: 600, width: '100%' }, children: [_jsx("summary", { style: { color: '#64748b', fontSize: 12, cursor: 'pointer' }, children: "Technical Details" }), _jsx("pre", { style: {
                                    marginTop: 8,
                                    padding: 12,
                                    borderRadius: 8,
                                    background: 'rgba(255,255,255,0.03)',
                                    border: '1px solid rgba(255,255,255,0.05)',
                                    fontSize: 11,
                                    color: '#64748b',
                                    overflow: 'auto',
                                    maxHeight: 200,
                                    textAlign: 'left',
                                    whiteSpace: 'pre-wrap',
                                }, children: this.state.error.stack })] }))] }));
        }
        return this.props.children;
    }
}
//# sourceMappingURL=ErrorBoundary.js.map