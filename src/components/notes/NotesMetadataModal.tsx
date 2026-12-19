import React, { useEffect, useMemo, useState } from 'react';
import { BookMarked, Check, Copy, X } from 'lucide-react';
import type { PdfNotesMetadata } from '../../types/tools';
import type { PageLabelSource } from './pageLabels';
import { buildCitationSuggestions } from './citationFormats';

interface NotesMetadataModalProps {
  open: boolean;
  metadata: PdfNotesMetadata;
  currentPageIndex?: number;
  currentPageLabel?: string;
  pageLabelSource?: PageLabelSource;
  onApplyBookPageOffset?: (anchorPageIndex: number, printedNumber: number) => void;
  onResetPageLabels?: () => void;
  onSave: (next: PdfNotesMetadata) => void;
  onClose: () => void;
}

const SOURCE_LABELS: Record<PageLabelSource, string> = {
  'pdf-labels': 'Aus PDF-Seitenlabels gelesen',
  detected: 'Automatisch aus Kopf-/Fußzeile erkannt',
  manual: 'Manuell angepasst',
  index: 'Standard (PDF-Seitenzahlen)',
};

async function copyTextLocally(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback weiter unten
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export const NotesMetadataModal: React.FC<NotesMetadataModalProps> = ({
  open,
  metadata,
  currentPageIndex = 0,
  currentPageLabel,
  pageLabelSource = 'index',
  onApplyBookPageOffset,
  onResetPageLabels,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<PdfNotesMetadata>(metadata);
  const [printedInput, setPrintedInput] = useState<string>(
    currentPageLabel || String(currentPageIndex + 1)
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(metadata);
      setPrintedInput(currentPageLabel || String(currentPageIndex + 1));
      setCopiedId(null);
    }
  }, [open, metadata, currentPageLabel, currentPageIndex]);

  const previewLabel = currentPageLabel || String(currentPageIndex + 1);
  const citations = useMemo(
    () => buildCitationSuggestions(draft, previewLabel),
    [draft, previewLabel]
  );

  if (!open) return null;

  const handleApplyOffset = () => {
    const parsed = parseInt(printedInput, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || !onApplyBookPageOffset) return;
    onApplyBookPageOffset(currentPageIndex, parsed);
  };

  const handleCopy = async (id: string, value: string) => {
    const ok = await copyTextLocally(value);
    if (!ok) return;
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Dokument-Metadaten bearbeiten"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <BookMarked className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Dokument-Metadaten & Zitiervorschläge
              </h2>
              <p className="text-xs text-slate-500">
                Für Zitierformate, Buch-Seitenzahlen und Markdown-Export
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Schließen"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="font-semibold text-slate-700">Titel</span>
            <input
              type="text"
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="z. B. Einführung in die Wissenschaftstheorie"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block space-y-1 sm:col-span-2">
              <span className="font-semibold text-slate-700">Autor(en)</span>
              <input
                type="text"
                value={draft.authors}
                onChange={(e) => setDraft({ ...draft, authors: e.target.value })}
                placeholder="z. B. Müller, Anna; Schmidt, Bernd"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">Jahr</span>
              <input
                type="text"
                value={draft.year}
                onChange={(e) => setDraft({ ...draft, year: e.target.value })}
                placeholder="z. B. 2024"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">DOI / Quelle / URL</span>
              <input
                type="text"
                value={draft.doiOrSource}
                onChange={(e) => setDraft({ ...draft, doiOrSource: e.target.value })}
                placeholder="z. B. 10.1000/xyz123"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">Verlag / Journal (optional)</span>
              <input
                type="text"
                value={draft.publisherOrJournal || ''}
                onChange={(e) => setDraft({ ...draft, publisherOrJournal: e.target.value })}
                placeholder="z. B. Suhrkamp / Journal of Research"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </label>
          </div>

          {onApplyBookPageOffset && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-blue-950">
                  Gedruckte Buch-Seitenzahlen
                </span>
                <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-blue-800 border border-blue-100">
                  {SOURCE_LABELS[pageLabelSource]}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-slate-600">
                  PDF-Seite <span className="font-mono font-semibold">{currentPageIndex + 1}</span> ist Buchseite:
                </span>
                <input
                  type="number"
                  min={1}
                  value={printedInput}
                  onChange={(e) => setPrintedInput(e.target.value)}
                  className="w-20 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleApplyOffset}
                  className="rounded-md bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-800"
                >
                  Übernehmen
                </button>
                {onResetPageLabels && pageLabelSource === 'manual' && (
                  <button
                    type="button"
                    onClick={onResetPageLabels}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Zurücksetzen
                  </button>
                )}
              </div>
              <p className="text-[10px] text-slate-500">
                Alle Verweise in den Notizen, Zitaten und Exporten verwenden diese gedruckten Seitenzahlen.
              </p>
            </div>
          )}

          {/* Live-Zitiervorschläge entlang gängiger wissenschaftlicher Standards */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-900">
                Zitiervorschläge (Beispielseite S. {previewLabel})
              </h3>
              <span className="text-[10px] text-slate-500">
                Mit Klick lokal kopieren
              </span>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {citations.map((item) => {
                const fullKey = `${item.id}_full`;
                const shortKey = `${item.id}_short`;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-800">
                        {item.name}
                      </span>
                      <div className="flex items-center gap-1">
                        {item.shortNote && (
                          <button
                            type="button"
                            onClick={() => handleCopy(shortKey, item.shortNote!)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-800 cursor-pointer"
                            title="Kurzbeleg kopieren"
                          >
                            {copiedId === shortKey ? (
                              <Check className="h-3 w-3 text-emerald-700" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span>{copiedId === shortKey ? 'Kopiert' : 'Kurzbeleg'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopy(fullKey, item.fullReference)}
                          className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800 hover:bg-blue-100 cursor-pointer"
                          title={`${item.name}-Eintrag kopieren`}
                        >
                          {copiedId === fullKey ? (
                            <Check className="h-3 w-3 text-emerald-700" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedId === fullKey ? 'Kopiert' : 'Vollbeleg'}</span>
                        </button>
                      </div>
                    </div>

                    {item.shortNote && (
                      <div className="text-[11px] text-slate-600">
                        <span className="text-slate-400">Kurz: </span>
                        <span className="font-mono text-slate-800">{item.shortNote}</span>
                      </div>
                    )}

                    <pre
                      className={`whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-800 ${
                        item.id === 'bibtex' ? 'font-mono text-[10px]' : 'font-sans'
                      }`}
                    >
                      {item.fullReference}
                    </pre>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Abbrechen
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            Speichern
          </button>
        </div>
      </div>
    </div>
  );
};
