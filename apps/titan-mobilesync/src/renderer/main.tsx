import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.js';
// @ts-expect-error path alias not resolving at type-check time
import { ErrorBoundary } from '@titan/ui';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary fallbackTitle="MobileSync Error" fallbackMessage="An unexpected error occurred. Please try again or reload the application.">
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
