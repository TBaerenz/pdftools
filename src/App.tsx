import React from 'react';
import { PrivacyEngineProvider, usePrivacyEngine } from './context/PrivacyEngineContext';
import { TOOLS_CATALOG } from './data/toolsCatalog';
import { TopNavBar } from './components/layout/TopNavBar';
import { PrivacyStatusBar } from './components/layout/PrivacyStatusBar';
import { UnderTheHoodModal } from './components/common/UnderTheHoodModal';
import { PrivacyOverviewModal } from './components/common/PrivacyOverviewModal';
import { StandardToolWorkspace } from './components/tools/StandardToolWorkspace';
import { PdfEditorWorkspace } from './components/editor/PdfEditorWorkspace';
import { HomeOverview } from './components/home/HomeOverview';

const MainShell: React.FC = () => {
  const { activeToolId } = usePrivacyEngine();
  const isHome = activeToolId === 'home';
  const activeTool =
    !isHome ? TOOLS_CATALOG.find((t) => t.id === activeToolId) || TOOLS_CATALOG[0] : null;

  const isEditMode = activeTool?.id === 'edit';

  return (
    <div
      className={
        isEditMode
          ? 'h-screen flex flex-col overflow-hidden bg-slate-50 text-slate-900'
          : 'min-h-screen flex flex-col bg-slate-50 text-slate-900 pb-16'
      }
    >
      <TopNavBar />

      <main className={isEditMode ? 'flex-1 min-h-0 flex flex-col overflow-y-auto' : 'flex-1'}>
        {isHome ? (
          <HomeOverview />
        ) : isEditMode ? (
          <PdfEditorWorkspace />
        ) : activeTool ? (
          <StandardToolWorkspace tool={activeTool} />
        ) : null}
      </main>

      {!isEditMode && <PrivacyStatusBar />}
      <UnderTheHoodModal />
      <PrivacyOverviewModal />
    </div>
  );
};

export function App() {
  return (
    <PrivacyEngineProvider>
      <MainShell />
    </PrivacyEngineProvider>
  );
}

export default App;
