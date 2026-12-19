import React from 'react';
import { PrivacyEngineProvider, usePrivacyEngine } from './context/PrivacyEngineContext';
import { TOOLS_CATALOG } from './data/toolsCatalog';
import { TopNavBar } from './components/layout/TopNavBar';
import { PrivacyStatusBar } from './components/layout/PrivacyStatusBar';
import { UnderTheHoodModal } from './components/common/UnderTheHoodModal';
import { PrivacyOverviewModal } from './components/common/PrivacyOverviewModal';
import { StandardToolWorkspace } from './components/tools/StandardToolWorkspace';
import { PdfEditorWorkspace } from './components/editor/PdfEditorWorkspace';
import { PdfNotesWorkspace } from './components/notes/PdfNotesWorkspace';
import { HomeOverview } from './components/home/HomeOverview';

const MainShell: React.FC = () => {
  const { activeToolId } = usePrivacyEngine();
  const isHome = activeToolId === 'home';
  const activeTool =
    !isHome ? TOOLS_CATALOG.find((t) => t.id === activeToolId) || TOOLS_CATALOG[0] : null;

  const isEditMode = activeTool?.id === 'edit';
  const isNotesMode = activeTool?.id === 'notes';
  const isFullWorkspace = isEditMode || isNotesMode;

  return (
    <div
      className={
        isFullWorkspace
          ? 'h-screen flex flex-col overflow-hidden bg-slate-50 text-slate-900'
          : 'min-h-screen flex flex-col bg-slate-50 text-slate-900 pb-16'
      }
    >
      <TopNavBar />

      <main className={isFullWorkspace ? 'flex-1 min-h-0 flex flex-col overflow-y-auto' : 'flex-1'}>
        {isHome ? (
          <HomeOverview />
        ) : isEditMode ? (
          <PdfEditorWorkspace />
        ) : isNotesMode ? (
          <PdfNotesWorkspace />
        ) : activeTool ? (
          <StandardToolWorkspace tool={activeTool} />
        ) : null}
      </main>

      {!isFullWorkspace && <PrivacyStatusBar />}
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
