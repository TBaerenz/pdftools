import React from 'react';
import {
  ArrowRight,
  BookOpenText,
  Crop,
  ExternalLink,
  FileImage,
  FileSpreadsheet,
  FileText,
  Hash,
  HelpCircle,
  Image,
  Layers,
  Lock,
  Minimize2,
  PenLine,
  PenTool,
  RotateCw,
  Scissors,
  Unlock,
} from 'lucide-react';
import { TOOL_CATEGORIES_META, TOOLS_CATALOG } from '../../data/toolsCatalog';
import { usePrivacyEngine } from '../../context/PrivacyEngineContext';
import type { ToolDefinition, ToolId } from '../../types/tools';

const TOOL_ICONS: Record<ToolId, React.ComponentType<{ className?: string }>> = {
  split: Scissors,
  merge: Layers,
  edit: PenLine,
  notes: BookOpenText,
  compress: Minimize2,
  rotate: RotateCw,
  crop: Crop,
  'page-numbers': Hash,
  'pdf-to-word': FileText,
  'word-to-pdf': FileText,
  'excel-to-pdf': FileSpreadsheet,
  'jpg-to-pdf': Image,
  'pdf-to-jpg': FileImage,
  sign: PenTool,
  protect: Lock,
  unlock: Unlock,
};

export const HomeOverview: React.FC = () => {
  const { setActiveToolId, setUnderTheHoodToolId } = usePrivacyEngine();

  const pinnedTools = TOOLS_CATALOG.filter((t) => t.pinned);

  const sections: { key: string; title: string; subtitle: string; tools: ToolDefinition[] }[] = [
    {
      key: 'pinned',
      title: 'Hauptwerkzeuge',
      subtitle: 'Die meistgenutzten PDF-Funktionen direkt im Zugriff.',
      tools: pinnedTools,
    },
    {
      key: 'pages-size',
      title: TOOL_CATEGORIES_META['pages-size'].label,
      subtitle: 'Dateigröße optimieren, Seiten drehen, zuschneiden und nummerieren.',
      tools: [...TOOL_CATEGORIES_META['pages-size'].tools],
    },
    {
      key: 'convert',
      title: TOOL_CATEGORIES_META.convert.label,
      subtitle: 'Dokumente, Tabellen und Bilder lokal in PDF oder zurück umwandeln.',
      tools: [...TOOL_CATEGORIES_META.convert.tools],
    },
    {
      key: 'security',
      title: TOOL_CATEGORIES_META.security.label,
      subtitle: 'PDFs unterschreiben, per AES-256 verschlüsseln oder entsperren.',
      tools: [...TOOL_CATEGORIES_META.security.tools],
    },
  ];

  const renderToolCard = (tool: ToolDefinition) => {
    const Icon = TOOL_ICONS[tool.id];
    const isWasm = tool.underTheHood.algorithmType === 'wasm-desktop';

    return (
      <div
        key={tool.id}
        role="button"
        tabIndex={0}
        onClick={() => setActiveToolId(tool.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setActiveToolId(tool.id);
          }
        }}
        className="group relative flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-2xs transition-all hover:border-blue-400 hover:shadow-md cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-blue-700 group-hover:bg-blue-50 transition-colors">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </div>

            <div className="flex items-center gap-1.5">
              <span
                className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                  isWasm
                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}
              >
                {isWasm ? 'WASM' : 'Basis-JS'}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setUnderTheHoodToolId(tool.id);
                }}
                onKeyDown={(e) => e.stopPropagation()}
                className="rounded-lg p-1 text-slate-400 hover:bg-blue-50 hover:text-blue-700 transition-colors"
                title={`Unter der Haube: ${tool.name}`}
                aria-label={`Technik-Info zu ${tool.name} öffnen`}
              >
                <HelpCircle className="h-4 w-4" />
              </button>
            </div>
          </div>

          <h3 className="mt-3.5 font-display text-base font-bold text-slate-900 group-hover:text-blue-800 transition-colors">
            {tool.name}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{tool.shortDesc}</p>
        </div>

        <div className="mt-4 flex items-center justify-between pt-3 border-t border-slate-100 text-xs font-medium text-blue-700">
          <span className="truncate text-[11px] text-slate-500">{tool.engineLabel}</span>
          <span className="inline-flex items-center gap-1 shrink-0 group-hover:translate-x-0.5 transition-transform">
            <span>Öffnen</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
      </div>
    );
  };

  return (
    <section className="mx-auto max-w-[1200px] px-4 sm:px-6 py-6 space-y-8">
      {/* Kategorisierte Werkzeug-Übersicht */}
      <div className="space-y-9">
        {sections.map((section) => (
          <div key={section.key} className="space-y-4">
            <div className="border-b border-slate-200 pb-2.5">
              <h2 className="font-display text-lg font-bold text-slate-900">{section.title}</h2>
              <p className="text-xs text-slate-500 mt-0.5">{section.subtitle}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {section.tools.map((tool) => renderToolCard(tool))}
              {section.key === 'convert' && (
                <a
                  href="https://tbaerenz.github.io/converter/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative flex flex-col justify-between rounded-2xl border border-dashed border-blue-300 bg-blue-50/40 p-5 text-left shadow-2xs transition-all hover:border-blue-500 hover:bg-blue-50/80 hover:shadow-md focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-700 group-hover:bg-blue-200/70 transition-colors">
                        <ExternalLink className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <span className="rounded-md border border-blue-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                        Externer Link
                      </span>
                    </div>
                    <h3 className="mt-3.5 font-display text-base font-bold text-slate-900 group-hover:text-blue-800 transition-colors">
                      Weitere Dateiformate
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      Viele weitere Dateiformate (z. B. Audio, Video, Bilder & Archive) im
                      Universal-Konverter umwandeln.
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between pt-3 border-t border-blue-200/60 text-xs font-medium text-blue-700">
                    <span className="truncate text-[11px] text-slate-500">
                      tbaerenz.github.io/converter
                    </span>
                    <span className="inline-flex items-center gap-1 shrink-0 group-hover:translate-x-0.5 transition-transform">
                      <span>Öffnen</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </a>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
