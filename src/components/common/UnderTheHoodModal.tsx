import React from 'react';
import { X, Cpu, WifiOff, Terminal, ShieldCheck } from 'lucide-react';
import { TOOLS_CATALOG } from '../../data/toolsCatalog';
import { usePrivacyEngine } from '../../context/PrivacyEngineContext';
import { LongHoverTooltip } from './LongHoverTooltip';

export const UnderTheHoodModal: React.FC = () => {
  const { underTheHoodToolId, setUnderTheHoodToolId } = usePrivacyEngine();

  if (!underTheHoodToolId) return null;
  const tool = TOOLS_CATALOG.find((t) => t.id === underTheHoodToolId);
  if (!tool) return null;

  const techBadgeText =
    tool.underTheHood.algorithmType === 'wasm-desktop'
      ? 'Kompiliertes Desktop-Programm als WebAssembly (WASM)'
      : tool.underTheHood.algorithmType === 'js-canvas'
      ? 'Klassische JS- & HTML5-Canvas-Pixelverarbeitung'
      : 'Klassische JS-Vektor- & Koordinaten-Algorithmen';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      onClick={() => setUnderTheHoodToolId(null)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="uth-title"
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-medium text-blue-700">
              Unter der Haube · {tool.engineLabel}
            </p>
            <h2 id="uth-title" className="font-display text-xl font-bold text-slate-900 mt-0.5">
              Wie funktioniert „{tool.name}“?
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setUnderTheHoodToolId(null)}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
            aria-label="Fenster schließen"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-sm text-slate-700">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center gap-2 font-display font-semibold text-slate-900">
              <Cpu className="h-4 w-4 text-blue-700 shrink-0" />
              <span>{techBadgeText}</span>
            </div>
            <p className="mt-2 leading-relaxed">{tool.underTheHood.howItWorks}</p>
            {tool.underTheHood.honestNote && (
              <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 leading-relaxed">
                {tool.underTheHood.honestNote}
              </p>
            )}
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Wichtige Fachbegriffe (kurz mit der Maus darauf verweilen für Erklärung):
            </h3>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-800">
              {tool.underTheHood.glossaryTerms.map((termKey) => (
                <LongHoverTooltip key={termKey} termKey={termKey} />
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-center gap-2 font-display font-semibold text-slate-900">
                <WifiOff className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>Selbst testen: Flugmodus-Test</span>
              </div>
              <ol className="mt-2 list-decimal pl-4 space-y-1 text-xs text-slate-600 leading-relaxed">
                <li>Lade diese Seite einmal komplett und öffne dein Werkzeug.</li>
                <li>Schalte WLAN / Mobile Daten aus (oder aktiviere den Flugmodus).</li>
                <li>Wähle ein PDF aus und führe die Aktion aus: Es funktioniert ohne Internet weiter!</li>
              </ol>
            </div>

            <div className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-center gap-2 font-display font-semibold text-slate-900">
                <Terminal className="h-4 w-4 text-blue-700 shrink-0" />
                <span>Für Neugierige: Netzwerk-Tab (F12)</span>
              </div>
              <ol className="mt-2 list-decimal pl-4 space-y-1 text-xs text-slate-600 leading-relaxed">
                <li>Drücke <kbd className="rounded border border-slate-300 bg-slate-100 px-1 font-mono text-[11px]">F12</kbd> und klicke auf den Tab <strong>Netzwerk</strong> (Network).</li>
                <li>Klicke auf das Löschen-Symbol, um die Liste zu leeren.</li>
                <li>Starte das PDF-Werkzeug: Du siehst <strong>0 Upload-Anfragen</strong> mit deinen Dokumenten.</li>
              </ol>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 text-emerald-800 font-medium">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              0 Bytes deiner Dokumente verlassen jemals dein Gerät.
            </span>
            <button
              type="button"
              onClick={() => setUnderTheHoodToolId(null)}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              Schließen
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
