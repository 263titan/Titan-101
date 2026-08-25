import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.js';
import { ErrorBoundary, ThemeProvider } from '@titan/ui';
import './styles.css';

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root not found in index.html');

const root = createRoot(container);
root.render(
  <React.StrictMode>
    <ErrorBoundary fallbackTitle="Launcher Error" fallbackMessage="An unexpected error occurred. Please try again or reload the application.">
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
