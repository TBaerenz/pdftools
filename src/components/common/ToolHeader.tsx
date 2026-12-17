import React from 'react';
import { HelpCircle, ShieldCheck } from 'lucide-react';
import type { ToolDefinition } from '../../types/tools';
import { usePrivacyEngine } from '../../context/PrivacyEngineContext';

interface ToolHeaderProps {
  tool: ToolDefinition;
  rightSlot?: React.ReactNode;
}

export const ToolHeader: React.FC<ToolHeaderProps> = ({ tool, rightSlot }) => {
  const { setUnderTheHoodToolId } = usePrivacyEngine();

  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
      <div className="max-w-2xl">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
          <span className="inline-flex items-center gap-1 text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <span>Zero-Upload</span>
          </span>
          <span aria-hidden="true">·</span>
          <span>{tool.engineLabel}</span>
        </div>
        <div className="mt-1 flex items-center gap-2">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {tool.name}
          </h1>
          <div className="relative group">
            <button
              type="button"
              onClick={() => setUnderTheHoodToolId(tool.id)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-blue-300 hover:text-blue-700 transition-colors"
              aria-label={`Technik-Erklärung für ${tool.name} öffnen`}
            >
              <HelpCircle className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
              <span>Unter der Haube</span>
            </button>
            <div
              role="tooltip"
              className="pointer-events-none hidden group-hover:block group-focus-within:block absolute left-0 top-full mt-2 z-40 w-72 rounded-xl border border-slate-200 bg-white p-3 text-left shadow-xl"
            >
              <div className="text-[11px] font-semibold text-blue-700">{tool.engineLabel}</div>
              <p className="mt-0.5 text-xs font-semibold text-slate-900">{tool.underTheHood.summary}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                {tool.underTheHood.howItWorks}
              </p>
            </div>
          </div>
        </div>
        <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{tool.shortDesc}</p>
      </div>

      {rightSlot && <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>}
    </div>
  );
};
