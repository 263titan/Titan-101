import React, { useState, useEffect } from 'react';
import { WelcomeScreen } from './components/WelcomeScreen.js';
import { DesignStudio } from './components/DesignStudio.js';

type Workspace = 'welcome' | 'cut' | 'engrave' | 'design';

declare global {
  interface Window {
    titanPlotsync: {
      app: { getVersion(): Promise<{ version: string; name: string }> };
      window: {
        minimize(): Promise<void>;
        maximize(): Promise<void>;
        close(): Promise<void>;
        isMaximized(): Promise<boolean>;
        onMaximizeChanged(cb: (maximized: boolean) => void): () => void;
      };
    };
  }
}

export function App() {
  const [workspace, setWorkspace] = useState<Workspace>('welcome');
  const [version, setVersion] = useState('v0.1.0');

  useEffect(() => {
    window.titanPlotsync?.app.getVersion().then((v) => setVersion(`v${v.version}`));
  }, []);

  if (workspace === 'welcome')
    return <WelcomeScreen onSelect={setWorkspace} version={version} />;

  if (workspace === 'design')
    return <DesignStudio onBack={() => setWorkspace('welcome')} version={version} />;

  // Cut and Engrave — share the design studio with production context
  return <DesignStudio onBack={() => setWorkspace('welcome')} version={version} />;
}
