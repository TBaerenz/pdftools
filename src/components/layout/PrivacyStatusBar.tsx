import React from 'react';
import { ShieldCheck, Cpu, Trash2, ExternalLink, Info, WifiOff, X } from 'lucide-react';
import { usePrivacyEngine } from '../../context/PrivacyEngineContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

const ENGINE_LABELS = {
  'pdf-lib': 'Basis-JS aktiv (pdf-lib)',
  'pdfjs-dist': 'Basis-JS aktiv (pdf.js)',
  'qpdf-wasm': 'Krypto-WASM (QPDF)',
  'ghostscript-wasm': 'Kompressions-WASM (Ghostscript)',
  'zetajs-wasm': 'Office-WASM (LibreOffice / ZetaJS)',
} as const;

export const PrivacyStatusBar: React.FC = () => {
  const {
    processedBytesTotal,
    activeEngine,
    cachedEngines,
    clearEngineCache,
    isProcessing,
    processingLabel,
    attentionGlowActive,
    attentionBubbleVisible,
    dismissAttentionBubble,
    setPrivacyModalOpen,
  } = usePrivacyEngine();

  const isOnline = useOnlineStatus();
  const processedMb = (processedBytesTotal / (1024 * 1024)).toFixed(2);

  return (
    <footer
      aria-label="Datenschutz- und Engine-Statusleiste"
      className={`fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-sm transition-shadow ${
        attentionGlowActive ? 'privacy-bar-glow' : ''
      }`}
    >
      {/* Aufmerksamkeits-Sprechblase bei Wartezeiten > 1s oder WASM-Download */}
      {attentionBubbleVisible && (
        <div className="absolute bottom-full left-4 sm:left-8 mb-2.5 z-40 max-w-sm">
          <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-slate-900 px-4 py-3 text-xs text-white shadow-xl">
            <button
              type="button"
              onClick={() => {
                dismissAttentionBubble();
                setPrivacyModalOpen(true);
              }}
              className="text-left leading-relaxed hover:underline focus-visible:outline-2 focus-visible:outline-white rounded"
            >
              Wartezeit? Schau dir kurz an, was gerade wirklich mit deinen Daten passiert ↓
            </button>
            <button
              type="button"
              onClick={dismissAttentionBubble}
              className="rounded p-0.5 text-slate-400 hover:text-white shrink-0"
              aria-label="Hinweis ausblenden"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-6 gap-y-1.5 px-4 sm:px-6 py-2 text-xs text-slate-600">
        {/* Live-Datenschutz-Status */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-800 whitespace-nowrap">
            <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>100 % lokal im Browser | 0 Bytes Dokumentdaten gesendet</span>
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-slate-300">
            ·
          </span>
          <span className="font-mono tabular-nums text-slate-700 whitespace-nowrap">
            {processedMb} MB lokal verarbeitet
          </span>
          {!isOnline && (
            <>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-amber-800 whitespace-nowrap">
                <WifiOff className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                <span>Offline-Modus aktiv</span>
              </span>
            </>
          )}
        </div>

        {/* Engine- & Cache-Status + Links */}
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="flex items-center gap-2 whitespace-nowrap">
            <Cpu className="h-3.5 w-3.5 text-blue-700 shrink-0" aria-hidden="true" />
            <span className="text-slate-700">
              {isProcessing && processingLabel ? processingLabel : ENGINE_LABELS[activeEngine]}
            </span>
            {cachedEngines.length > 0 && (
              <span className="text-slate-500">
                ({cachedEngines.length} WASM lokal gecacht)
              </span>
            )}
            {cachedEngines.length > 0 && (
              <button
                type="button"
                onClick={clearEngineCache}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                title="Lokal zwischengespeicherte WASM-Engines löschen"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                <span>Cache leeren</span>
              </button>
            )}
          </div>

          <span aria-hidden="true" className="hidden md:inline text-slate-300">
            ·
          </span>

          <div className="flex items-center gap-3 whitespace-nowrap">
            <button
              type="button"
              onClick={() => setPrivacyModalOpen(true)}
              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
            >
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Datenschutz & Technik</span>
            </button>
            <a
              href="https://github.com/TBaerenz/pdftools"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 hover:underline"
            >
              <span>GitHub</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
};
