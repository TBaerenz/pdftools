import React from 'react';
import { PrivacyEngineProvider, usePrivacyEngine } from './context/PrivacyEngineContext';
import { TOOLS_CATALOG } from './data/toolsCatalog';
import { TopNavBar } from './components/layout/TopNavBar';
import { PrivacyStatusBar } from './components/layout/PrivacyStatusBar';
import { UnderTheHoodModal } from './components/common/UnderTheHoodModal';
import { PrivacyOverviewModal } from './components/common/PrivacyOverviewModal';
import { StandardToolWorkspace } from './components/tools/StandardToolWorkspace';
import { PdfEditorWorkspace } from './components/editor/PdfEditorWorkspace';

const MainShell: React.FC = () => {
  const { activeToolId } = usePrivacyEngine();
  const activeTool = TOOLS_CATALOG.find((t) => t.id === activeToolId) || TOOLS_CATALOG[0];

  const isEditMode = activeTool.id === 'edit';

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
        {isEditMode ? (
          <PdfEditorWorkspace />
        ) : (
          <StandardToolWorkspace tool={activeTool} />
        )}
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
