import React, { useEffect, useState } from 'react';
import { BookMarked, X } from 'lucide-react';
import type { PdfNotesMetadata } from '../../types/tools';

interface NotesMetadataModalProps {
  open: boolean;
  metadata: PdfNotesMetadata;
  onSave: (next: PdfNotesMetadata) => void;
  onClose: () => void;
}

export const NotesMetadataModal: React.FC<NotesMetadataModalProps> = ({
  open,
  metadata,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<PdfNotesMetadata>(metadata);

  useEffect(() => {
    if (open) setDraft(metadata);
  }, [open, metadata]);

  if (!open) return null;

  const shortAuthor = draft.authors.split(',')[0]?.split(';')[0]?.trim() || 'Autor';
  const citationPreview = `(${shortAuthor}${draft.year ? ` ${draft.year}` : ''}, S. 14)`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Dokument-Metadaten bearbeiten"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <BookMarked className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Dokument-Metadaten
              </h2>
              <p className="text-xs text-slate-500">
                Für automatische Zitierangaben und den Markdown-Export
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
                placeholder="z. B. Müller, A.; Schmidt, B."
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

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-slate-500">Vorschau Zitierhilfe:</span>
            <span className="font-mono text-xs font-semibold text-slate-800">
              {citationPreview}
            </span>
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
