import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.js';
// @ts-expect-error path alias not resolving at type-check time
import { ErrorBoundary } from '@titan/ui';

const root = createRoot(document.getElementById('root')!);
root.render(
  <ErrorBoundary fallbackTitle="FontSync Error" fallbackMessage="An unexpected error occurred. Please try again or reload the application.">
    <App />
  </ErrorBoundary>,
);
