import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App.js';
import { ErrorBoundary } from '@titan/ui';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary fallbackTitle="PrintSync Error" fallbackMessage="An unexpected error occurred in the production workspace.">
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
