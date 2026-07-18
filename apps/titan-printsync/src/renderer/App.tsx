import { TopMenuBar } from './components/TopMenuBar.js';
import { PrimaryToolbar } from './components/PrimaryToolbar.js';
import { LeftDocker } from './components/LeftDocker.js';
import { RightDocker } from './components/RightDocker.js';
import { ProductionCanvas } from './components/ProductionCanvas.js';
import { BottomPanel } from './components/BottomPanel.js';

export function App() {
  return (
    <div className="h-screen w-screen bg-slate-950 text-slate-100 flex flex-col font-sans select-none antialiased overflow-hidden">
      <TopMenuBar />
      <PrimaryToolbar />
      <div className="flex-1 flex min-h-0 w-full relative">
        <LeftDocker />
        <ProductionCanvas />
        <RightDocker />
      </div>
      <BottomPanel />
    </div>
  );
}
