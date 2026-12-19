import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Cpu,
  ExternalLink,
  HardDrive,
  HelpCircle,
  Info,
  Menu,
  ShieldCheck,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { TOOL_CATEGORIES_META, TOOLS_CATALOG } from '../../data/toolsCatalog';
import { usePrivacyEngine } from '../../context/PrivacyEngineContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import type { ActiveViewId, ToolDefinition, ToolId } from '../../types/tools';
import { PWAInstallButton } from '../common/PWAInstallButton';

const ENGINE_LABELS = {
  'pdf-lib': 'Basis-JS aktiv (pdf-lib)',
  'pdfjs-dist': 'Basis-JS aktiv (pdf.js)',
  'qpdf-wasm': 'Krypto-WASM (QPDF)',
  'ghostscript-wasm': 'Kompressions-WASM (Ghostscript)',
  'zetajs-wasm': 'Office-WASM (LibreOffice / ZetaJS)',
} as const;

export const TopNavBar: React.FC = () => {
  const {
    activeToolId,
    setActiveToolId,
    setUnderTheHoodToolId,
    setPrivacyModalOpen,
    processedBytesTotal,
    activeEngine,
    cachedEngines,
    clearEngineCache,
    isProcessing,
    processingLabel,
    attentionGlowActive,
    attentionBubbleVisible,
    dismissAttentionBubble,
  } = usePrivacyEngine();

  const isOnline = useOnlineStatus();
  const [openMenu, setOpenMenu] = useState<'pages-size' | 'convert' | 'security' | 'more-mobile' | null>(null);
  const [hoveredInfoId, setHoveredInfoId] = useState<ToolId | null>(null);
  const [zeroUploadOpen, setZeroUploadOpen] = useState(false);
  const navRef = useRef<HTMLDivElement | null>(null);

  const pinnedTools = TOOLS_CATALOG.filter((t) => t.pinned);
  const processedMb = (processedBytesTotal / (1024 * 1024)).toFixed(2);
  const hasSharedArrayBuffer = typeof SharedArrayBuffer !== 'undefined';

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setZeroUploadOpen(false);
        setHoveredInfoId(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setZeroUploadOpen(false);
        setHoveredInfoId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const selectTool = (id: ActiveViewId) => {
    setActiveToolId(id);
    setOpenMenu(null);
    setHoveredInfoId(null);
  };

  const renderInfoPopover = (tool: ToolDefinition, alignRight = false) => (
    <div
      role="tooltip"
      className={`pointer-events-none absolute top-full mt-2 z-50 w-72 rounded-xl border border-slate-200 bg-white p-3.5 text-left shadow-xl ${
        alignRight ? 'right-0' : 'left-1/2 -translate-x-1/2'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-blue-700">
        <span>{tool.engineLabel}</span>
        <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] text-blue-800">
          100 % lokal
        </span>
      </div>
      <p className="mt-1 text-xs font-semibold text-slate-900">{tool.underTheHood.summary}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
        {tool.underTheHood.howItWorks}
      </p>
      <p className="mt-2 border-t border-slate-100 pt-1.5 text-[10px] font-medium text-blue-700">
        Klicken für Flugmodus-Test, F12-Anleitung & Fachbegriffe
      </p>
    </div>
  );

  const renderDropdownItem = (tool: ToolDefinition) => {
    const isActive = activeToolId === tool.id;
    const isInfoOpen = hoveredInfoId === tool.id;
    return (
      <div
        key={tool.id}
        className={`relative flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors ${
          isActive ? 'bg-blue-50 text-blue-800 font-medium' : 'text-slate-700 hover:bg-slate-100'
        }`}
      >
        <button
          type="button"
          onClick={() => selectTool(tool.id)}
          className="flex-1 text-left focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
        >
          <span className="block">{tool.name}</span>
          <span className="block text-[11px] text-slate-500 font-normal">
            {tool.engineLabel}
          </span>
        </button>
        <div
          className="relative shrink-0"
          onMouseEnter={() => setHoveredInfoId(tool.id)}
          onMouseLeave={() => setHoveredInfoId((prev) => (prev === tool.id ? null : prev))}
        >
          <button
            type="button"
            onFocus={() => setHoveredInfoId(tool.id)}
            onBlur={() => setHoveredInfoId((prev) => (prev === tool.id ? null : prev))}
            onClick={(e) => {
              e.stopPropagation();
              setHoveredInfoId(null);
              setUnderTheHoodToolId(tool.id);
              setOpenMenu(null);
            }}
            className="rounded-md p-1.5 text-slate-400 hover:bg-white hover:text-blue-700 transition-colors"
            aria-label={`Technik-Info zu ${tool.name} anzeigen`}
          >
            <HelpCircle className="h-4 w-4" />
          </button>
          {isInfoOpen && renderInfoPopover(tool, true)}
        </div>
      </div>
    );
  };

  const renderExternalConverterLink = () => (
    <div className="mt-1.5 border-t border-slate-100 pt-1.5">
      <a
        href="https://tbaerenz.github.io/converter/"
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => {
          setOpenMenu(null);
          setHoveredInfoId(null);
        }}
        className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm text-blue-700 hover:bg-blue-50 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        <span className="min-w-0">
          <span className="block font-medium">Weitere Dateiformate konvertieren</span>
          <span className="block text-[11px] text-slate-500 font-normal truncate">
            Audio, Video, Bilder, Archive & mehr
          </span>
        </span>
        <ExternalLink className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
      </a>
    </div>
  );

  return (
    <header
      ref={navRef}
      className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm"
    >
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-3 sm:px-6 py-2">
        {/* Zone 1: Brand Wordmark -> Startseite (Übersicht aller Tools) */}
        <button
          type="button"
          onClick={() => selectTool('home')}
          title="Zur Übersicht aller PDF-Werkzeuge"
          aria-label="LokalPDF Startseite – Übersicht aller PDF-Werkzeuge"
          className={`font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded-lg px-1.5 py-0.5 transition-colors ${
            activeToolId === 'home'
              ? 'text-blue-700 bg-blue-50/70'
              : 'text-slate-900 hover:text-blue-700 hover:bg-slate-100'
          }`}
        >
          LokalPDF
        </button>

        {/* Zone 2: 3 immer angeheftete Werkzeuge + kategorisierte Ordner */}
        <nav aria-label="Hauptnavigation PDF-Werkzeuge" className="flex items-center gap-1.5 sm:gap-2 overflow-visible">
          {/* 3 angeheftete Werkzeuge (immer direkt sichtbar) */}
          <div className="flex items-center gap-1 sm:gap-1.5">
            {pinnedTools.map((tool) => {
              const isActive = activeToolId === tool.id;
              const isInfoOpen = hoveredInfoId === tool.id;
              return (
                <div
                  key={tool.id}
                  className={`relative inline-flex items-center rounded-lg transition-colors ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectTool(tool.id)}
                    className="px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded-l-lg"
                  >
                    {tool.name}
                  </button>
                  <div
                    className="relative flex items-center"
                    onMouseEnter={() => setHoveredInfoId(tool.id)}
                    onMouseLeave={() => setHoveredInfoId((prev) => (prev === tool.id ? null : prev))}
                  >
                    <button
                      type="button"
                      onFocus={() => setHoveredInfoId(tool.id)}
                      onBlur={() => setHoveredInfoId((prev) => (prev === tool.id ? null : prev))}
                      onClick={() => {
                        setHoveredInfoId(null);
                        setUnderTheHoodToolId(tool.id);
                      }}
                      className={`pr-2 pl-0.5 py-1.5 rounded-r-lg transition-colors ${
                        isActive ? 'text-slate-300 hover:text-white' : 'text-slate-400 hover:text-blue-700'
                      }`}
                      aria-label={`Technik-Info zu ${tool.name}`}
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                    </button>
                    {isInfoOpen && renderInfoPopover(tool)}
                  </div>
                </div>
              );
            })}
          </div>

          <span className="hidden lg:inline-block h-5 w-px bg-slate-200 mx-1" aria-hidden="true" />

          {/* Desktop (>= lg): 3 Themen-Ordner */}
          <div className="hidden lg:flex items-center gap-1">
            {(['pages-size', 'convert', 'security'] as const).map((catKey) => {
              const meta = TOOL_CATEGORIES_META[catKey];
              const hasActiveChild = meta.tools.some((t) => t.id === activeToolId);
              const isOpen = openMenu === catKey;

              return (
                <div key={catKey} className="relative">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => {
                      setZeroUploadOpen(false);
                      setOpenMenu(isOpen ? null : catKey);
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                      hasActiveChild
                        ? 'bg-blue-50 text-blue-800'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span>{meta.label}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {isOpen && (
                    <div className="absolute left-0 top-full mt-1.5 w-76 rounded-xl border border-slate-200 bg-white p-2 shadow-lg z-50">
                      <div className="px-2.5 py-1 text-[11px] font-medium text-slate-500">
                        {meta.label}
                      </div>
                      <div className="mt-1 space-y-0.5">
                        {meta.tools.map((t) => renderDropdownItem(t))}
                      </div>
                      {catKey === 'convert' && renderExternalConverterLink()}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Schmale Bildschirme (< lg): Gemeinsamer Ordner „Weitere Werkzeuge“ */}
          <div className="relative lg:hidden">
            <button
              type="button"
              aria-expanded={openMenu === 'more-mobile'}
              onClick={() => {
                setZeroUploadOpen(false);
                setOpenMenu(openMenu === 'more-mobile' ? null : 'more-mobile');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs sm:text-sm font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              {openMenu === 'more-mobile' ? (
                <X className="h-3.5 w-3.5" />
              ) : (
                <Menu className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">Weitere Werkzeuge</span>
              <span className="sm:hidden">Mehr</span>
            </button>

            {openMenu === 'more-mobile' && (
              <div className="fixed sm:absolute right-3 sm:right-0 top-14 sm:top-full sm:mt-1.5 w-[min(92vw,340px)] max-h-[75vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-xl z-50 space-y-3">
                {(['pages-size', 'convert', 'security'] as const).map((catKey) => {
                  const meta = TOOL_CATEGORIES_META[catKey];
                  return (
                    <div key={catKey}>
                      <div className="px-2.5 py-1 text-xs font-semibold text-slate-500 border-b border-slate-100">
                        {meta.label}
                      </div>
                      <div className="mt-1 space-y-0.5">
                        {meta.tools.map((t) => renderDropdownItem(t))}
                      </div>
                      {catKey === 'convert' && renderExternalConverterLink()}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </nav>

        {/* Zone 3: PWA Install + Zero-Upload Icon & Groß-Tooltip */}
        <div className="relative flex items-center gap-2 shrink-0">
          <div className="hidden md:inline-flex">
            <PWAInstallButton />
          </div>

          <button
            type="button"
            aria-expanded={zeroUploadOpen}
            onClick={() => {
              setOpenMenu(null);
              dismissAttentionBubble();
              setZeroUploadOpen((open) => !open);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
              zeroUploadOpen
                ? 'border-emerald-400 bg-emerald-100 text-emerald-950 shadow-xs'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            } ${(activeToolId === 'edit' || activeToolId === 'notes') && attentionGlowActive ? 'ring-2 ring-sky-500 ring-offset-1' : ''}`}
            aria-label="Zero-Upload Datenschutz- & Engine-Status öffnen"
          >
            <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Zero-Upload</span>
            <ChevronDown
              className={`h-3 w-3 text-emerald-700 transition-transform ${
                zeroUploadOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* Aufmerksamkeits-Sprechblase im Vollbild-Workspace (da dort keine untere Leiste existiert) */}
          {(activeToolId === 'edit' || activeToolId === 'notes') && attentionBubbleVisible && !zeroUploadOpen && (
            <div className="absolute right-0 top-full mt-2 z-50 w-72">
              <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-slate-900 px-3.5 py-2.5 text-xs text-white shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    dismissAttentionBubble();
                    setZeroUploadOpen(true);
                  }}
                  className="text-left leading-relaxed hover:underline"
                >
                  Wartezeit? Klick auf <strong>Zero-Upload ↑</strong>, um zu sehen, was lokal passiert.
                </button>
                <button
                  type="button"
                  onClick={dismissAttentionBubble}
                  className="rounded p-0.5 text-slate-400 hover:text-white shrink-0"
                  aria-label="Hinweis schließen"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Großer Zero-Upload Tooltip / Popover */}
          {zeroUploadOpen && (
            <div
              role="dialog"
              aria-label="Zero-Upload Datenschutz- und Engine-Status"
              className="absolute right-0 top-full mt-2 z-50 w-[min(92vw,24rem)] rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl space-y-3.5 text-xs text-slate-700"
            >
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0" />
                  <div>
                    <div className="font-display text-sm font-bold text-slate-900">
                      100 % lokal im Browser
                    </div>
                    <div className="text-[11px] font-medium text-emerald-700">
                      0 Bytes Dokumentdaten gesendet
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setZeroUploadOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                  aria-label="Schließen"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="text-xs leading-relaxed text-slate-600">
                Alle Berechnungen laufen direkt in einem{' '}
                <strong className="text-slate-800">Web Worker</strong> auf deinem Gerät. Deine PDFs
                verlassen niemals deinen Browser.
              </p>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Lokal verarbeitet:</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {processedMb} MB
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <Cpu className="h-3.5 w-3.5 text-blue-700" />
                    <span>Aktive Engine:</span>
                  </span>
                  <span className="font-medium text-slate-900 truncate max-w-[190px]">
                    {isProcessing && processingLabel ? processingLabel : ENGINE_LABELS[activeEngine]}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">SharedArrayBuffer:</span>
                  <span className="font-mono font-medium text-slate-800">
                    {hasSharedArrayBuffer ? 'Aktiv (COOP/COEP)' : 'Eingeschränkt'}
                  </span>
                </div>
                {!isOnline && (
                  <div className="flex items-center justify-between gap-2 text-amber-800 font-medium pt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <WifiOff className="h-3.5 w-3.5" />
                      <span>Verbindung:</span>
                    </span>
                    <span>Offline-Modus aktiv</span>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                    <HardDrive className="h-3.5 w-3.5 text-slate-600" />
                    <span>WASM-Engine-Cache</span>
                  </span>
                  {cachedEngines.length > 0 && (
                    <button
                      type="button"
                      onClick={clearEngineCache}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Cache leeren</span>
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  {cachedEngines.length === 0
                    ? 'Basis-JS aktiv · Noch keine schweren WASM-Module lokal gecacht.'
                    : `${cachedEngines.length} Engine(s) lokal gecacht: ${cachedEngines
                        .map((e) => e.label)
                        .join(', ')}`}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setZeroUploadOpen(false);
                    setPrivacyModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                >
                  <Info className="h-3.5 w-3.5" />
                  <span>Datenschutz & Technik im Detail</span>
                </button>
                <a
                  href="https://github.com/TBaerenz/pdftools"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 hover:underline"
                >
                  <span>GitHub</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
