import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App.js';
import { ErrorBoundary } from '@titan/ui';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary fallbackTitle="PlotSync Error" fallbackMessage="An unexpected error occurred. Please try again or reload the application.">
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
