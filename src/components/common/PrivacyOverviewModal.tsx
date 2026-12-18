import React from 'react';
import { X, ShieldCheck, HardDrive, Trash2, Cpu } from 'lucide-react';
import { usePrivacyEngine } from '../../context/PrivacyEngineContext';
import { LongHoverTooltip } from './LongHoverTooltip';

export const PrivacyOverviewModal: React.FC = () => {
  const {
    privacyModalOpen,
    setPrivacyModalOpen,
    processedBytesTotal,
    cachedEngines,
    clearEngineCache,
  } = usePrivacyEngine();

  if (!privacyModalOpen) return null;

  const processedMb = (processedBytesTotal / (1024 * 1024)).toFixed(2);
  const hasSharedArrayBuffer = typeof SharedArrayBuffer !== 'undefined';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      onClick={() => setPrivacyModalOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-modal-title"
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-6 w-6 text-emerald-700 shrink-0" />
            <div>
              <h2 id="privacy-modal-title" className="font-display text-xl font-bold text-slate-900">
                Datenschutz & Technik-Übersicht
              </h2>
              <p className="text-xs text-slate-600">
                Warum hier wirklich 0 Bytes deiner Dokumente hochgeladen werden
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPrivacyModalOpen(false)}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Übersicht schließen"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-sm text-slate-700 leading-relaxed">
          <p>
            Herkömmliche PDF-Webseiten laden deine Zeugnisse, Verträge oder Hausarbeiten auf fremde Server.
            Diese Anwendung arbeitet nach dem <LongHoverTooltip termKey="clientSide">Client-Side</LongHoverTooltip>-Prinzip:
            Dein Browser lädt ausschließlich die selbst gehosteten App-Dateien (inklusive lokal gebündelter Schriftarten – ohne Google Fonts oder externe CDNs) herunter. Danach findet jede Berechnung im{' '}
            <LongHoverTooltip termKey="webWorker">Web Worker</LongHoverTooltip> direkt auf deinem Gerät statt.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="font-display text-sm font-semibold text-slate-900">
                Live-Bilanz dieser Sitzung
              </div>
              <dl className="mt-2 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Gesendete Dokumentdaten:</dt>
                  <dd className="font-mono tabular-nums font-semibold text-emerald-700">0 Bytes</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Lokal im Browser verarbeitet:</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-900">{processedMb} MB</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">
                    <LongHoverTooltip termKey="sharedArrayBuffer">SharedArrayBuffer</LongHoverTooltip>:
                  </dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {hasSharedArrayBuffer ? 'Aktiv (COOP/COEP)' : 'Eingeschränkt'}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900">
                <Cpu className="h-4 w-4 text-blue-700" />
                <span>Zwei Arten von Browser-Technik</span>
              </div>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-600">
                <li>
                  <strong>1. Basis-JS:</strong> Schnelle JavaScript-Algorithmen (z. B. Teilen, Zusammenfügen, Drehen) starten sofort ohne Nachladen.
                </li>
                <li>
                  <strong>2. <LongHoverTooltip termKey="wasm">WebAssembly (WASM)</LongHoverTooltip>:</strong> Echte Desktop-Programme (QPDF, Ghostscript, LibreOffice) laufen kompiliert im Browser.
                </li>
              </ul>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-slate-700" />
                <span className="font-display text-sm font-semibold text-slate-900">
                  Lokaler <LongHoverTooltip termKey="browserCache">Browser-Cache</LongHoverTooltip> für WASM-Engines
                </span>
              </div>
              <button
                type="button"
                onClick={clearEngineCache}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Engine-Cache leeren</span>
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              {cachedEngines.length === 0
                ? 'Derzeit sind keine schweren WASM-Module im On-Demand-Cache gespeichert (Basis-JS ist jederzeit einsatzbereit).'
                : `Lokal gecacht für den Offline-Betrieb: ${cachedEngines.map((e) => e.label).join(', ')}.`}
            </p>
            <p className="mt-2 text-xs text-slate-600">
              Dank <LongHoverTooltip termKey="serviceWorker">Service Worker</LongHoverTooltip> und{' '}
              <LongHoverTooltip termKey="indexedDB">IndexedDB</LongHoverTooltip> bleiben App und Editor-Projekte auch im Flugmodus auf deinem Gerät gespeichert.
            </p>
          </div>
        </div>

        <div className="mt-5 flex justify-end border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={() => setPrivacyModalOpen(false)}
            className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Zurück zur Anwendung
          </button>
        </div>
      </div>
    </div>
  );
};
