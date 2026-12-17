import React, { useRef, useState } from 'react';
import { FileUp, Sparkles } from 'lucide-react';
import { createSampleGermanPdf } from '../../utils/samplePdf';

interface FileDropZoneProps {
  accept: string;
  multiple?: boolean;
  label: string;
  subLabel: string;
  onFilesSelected: (files: File[]) => void;
  allowSamplePdf?: boolean;
}

export const FileDropZone: React.FC<FileDropZoneProps> = ({
  accept,
  multiple = false,
  label,
  subLabel,
  onFilesSelected,
  allowSamplePdf = true,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const list = Array.from(e.dataTransfer.files || []);
    if (list.length > 0) {
      onFilesSelected(multiple ? list : [list[0]]);
    }
  };

  const handleSample = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const sample = await createSampleGermanPdf();
    onFilesSelected([sample]);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`group flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 ${
        dragging
          ? 'border-blue-600 bg-blue-50/70'
          : 'border-slate-300 bg-white hover:border-blue-500 hover:bg-slate-50/60'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          const list = Array.from(e.target.files || []);
          if (list.length > 0) {
            onFilesSelected(multiple ? list : [list[0]]);
          }
          e.target.value = '';
        }}
      />

      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-blue-700 group-hover:bg-blue-50 transition-colors">
        <FileUp className="h-6 w-6" aria-hidden="true" />
      </div>

      <p className="mt-3 font-display text-base font-semibold text-slate-900">{label}</p>
      <p className="mt-1 text-xs text-slate-500">{subLabel}</p>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
        <span className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white group-hover:bg-slate-800 transition-colors">
          Datei vom Gerät wählen
        </span>
        {allowSamplePdf && accept.includes('.pdf') && (
          <button
            type="button"
            onClick={handleSample}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
            <span>Beispiel-PDF laden</span>
          </button>
        )}
      </div>
    </div>
  );
};
