import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Highlighter,
  ListTree,
  Loader2,
  MessageSquareQuote,
  NotebookPen,
  Pencil,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  PdfNotesHighlight,
  PdfNotesOutlineItem,
  PdfNotesSemanticColorId,
  PdfNotesSidebarTab,
  PdfNotesSnapshot,
} from '../../types/tools';
import { getSemanticColorPreset, SEMANTIC_COLOR_PRESETS } from './constants';
import { formatPageLabel, formatPageRef } from './pageLabels';
import type { NotesSearchResult, NotesSearchSource } from './notesSearch';

interface NotesSidebarHubProps {
  activeTab: PdfNotesSidebarTab;
  onTabChange: (tab: PdfNotesSidebarTab) => void;
  outline: PdfNotesOutlineItem[];
  pageCount: number;
  pageLabels?: string[];
  currentPageIndex: number;
  onJumpToPage: (pageIndex: number) => void;
  onJumpToHighlight: (highlight: PdfNotesHighlight) => void;
  onQuoteHighlight: (highlight: PdfNotesHighlight) => void;
  onDeleteHighlight: (id: string) => void;
  highlights: PdfNotesHighlight[];
  snapshots: PdfNotesSnapshot[];
  onDeleteSnapshot: (id: string) => void;
  selectedColorFilter: PdfNotesSemanticColorId | 'all';
  onColorFilterChange: (color: PdfNotesSemanticColorId | 'all') => void;
  selectedTagFilter: string | null;
  onTagFilterChange: (tag: string | null) => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  searchSourceFilter: NotesSearchSource;
  onSearchSourceFilterChange: (source: NotesSearchSource) => void;
  searchResults: NotesSearchResult[];
  isIndexingPdf: boolean;
  indexProgress: { current: number; total: number } | null;
  pdfIndexed: boolean;
  onTriggerIndexPdf: () => void;
  onSelectSearchResult: (result: NotesSearchResult) => void;
  customColorLabels?: Partial<Record<PdfNotesSemanticColorId, string>>;
  onUpdateColorLabel?: (colorId: PdfNotesSemanticColorId, label: string) => void;
  onClose?: () => void;
}

export const NotesSidebarHub: React.FC<NotesSidebarHubProps> = ({
  activeTab,
  onTabChange,
  outline,
  pageCount,
  pageLabels,
  currentPageIndex,
  onJumpToPage,
  onJumpToHighlight,
  onQuoteHighlight,
  onDeleteHighlight,
  highlights,
  snapshots,
  onDeleteSnapshot,
  selectedColorFilter,
  onColorFilterChange,
  selectedTagFilter,
  onTagFilterChange,
  searchQuery,
  onSearchQueryChange,
  searchSourceFilter,
  onSearchSourceFilterChange,
  searchResults,
  isIndexingPdf,
  indexProgress,
  pdfIndexed,
  onTriggerIndexPdf,
  onSelectSearchResult,
  customColorLabels,
  onUpdateColorLabel,
  onClose,
}) => {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [editingColors, setEditingColors] = useState(false);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Markierungen + Snapshots pro Seite zählen (für Indikatoren im Inhaltsverzeichnis)
  const itemsByPage = useMemo(() => {
    const map = new Map<number, number>();
    for (const h of highlights) {
      map.set(h.pageIndex, (map.get(h.pageIndex) || 0) + 1);
    }
    for (const s of snapshots) {
      map.set(s.pageIndex, (map.get(s.pageIndex) || 0) + 1);
    }
    return map;
  }, [highlights, snapshots]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const h of highlights) {
      for (const t of h.tags) set.add(t);
    }
    for (const s of snapshots) {
      for (const t of s.tags) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'de'));
  }, [highlights, snapshots]);

  const filteredHighlights = useMemo(() => {
    return highlights
      .filter((h) => {
        if (selectedColorFilter !== 'all' && h.colorId !== selectedColorFilter) return false;
        if (selectedTagFilter && !h.tags.includes(selectedTagFilter)) return false;
        return true;
      })
      .sort((a, b) => a.pageIndex - b.pageIndex || a.createdAt - b.createdAt);
  }, [highlights, selectedColorFilter, selectedTagFilter]);

  const filteredSnapshots = useMemo(() => {
    if (selectedColorFilter !== 'all') return [];
    return snapshots
      .filter((s) => !selectedTagFilter || s.tags.includes(selectedTagFilter))
      .sort((a, b) => a.pageIndex - b.pageIndex || a.createdAt - b.createdAt);
  }, [snapshots, selectedColorFilter, selectedTagFilter]);

  const totalAnnotationsCount = highlights.length + snapshots.length;

  const renderOutlineNodes = (nodes: PdfNotesOutlineItem[]) => (
    <ul className="space-y-0.5">
      {nodes.map((node) => {
        const hasChildren = node.children.length > 0;
        const isCollapsed = collapsedIds.has(node.id);
        const isActive = node.pageIndex >= 0 && node.pageIndex === currentPageIndex;
        const pageCountBadge = node.pageIndex >= 0 ? itemsByPage.get(node.pageIndex) || 0 : 0;

        return (
          <li key={node.id}>
            <div
              className={`group flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs transition-colors ${
                isActive
                  ? 'bg-blue-50 text-blue-800 font-semibold'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
              style={{ paddingLeft: `${8 + Math.min(node.level, 4) * 12}px` }}
            >
              {hasChildren ? (
                <button
                  type="button"
                  onClick={() => toggleCollapse(node.id)}
                  className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-700 shrink-0"
                  aria-label={isCollapsed ? 'Unterkapitel aufklappen' : 'Unterkapitel einklappen'}
                >
                  {isCollapsed ? (
                    <ChevronRight className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              ) : (
                <span className="w-4 shrink-0" aria-hidden="true" />
              )}

              <button
                type="button"
                disabled={node.pageIndex < 0}
                onClick={() => node.pageIndex >= 0 && onJumpToPage(node.pageIndex)}
                className="flex-1 truncate text-left disabled:cursor-default disabled:opacity-60"
                title={node.title}
              >
                {node.title}
              </button>

              {pageCountBadge > 0 && (
                <span
                  className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900 shrink-0"
                  title={`${pageCountBadge} Markierung(en)/Snapshot(s) auf dieser Seite`}
                >
                  {pageCountBadge}
                </span>
              )}

              {node.pageIndex >= 0 && (
                <span className="font-mono text-[10px] tabular-nums text-slate-400 shrink-0 ml-0.5">
                  {formatPageLabel(node.pageIndex, pageLabels)}
                </span>
              )}
            </div>

            {hasChildren && !isCollapsed && renderOutlineNodes(node.children)}
          </li>
        );
      })}
    </ul>
  );

  const tabs: {
    id: PdfNotesSidebarTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'outline', label: 'Inhalt', icon: ListTree },
    {
      id: 'annotations',
      label: 'Annotationen',
      icon: Highlighter,
      badge: totalAnnotationsCount || undefined,
    },
    { id: 'search', label: 'Suche', icon: Search },
  ];

  return (
    <aside
      aria-label="Navigations- und Wissens-Hub"
      className="flex h-full min-h-0 flex-col bg-white border-r border-slate-200 select-none"
    >
      {/* Tab-Kopfzeile */}
      <div className="flex items-center justify-between gap-1 border-b border-slate-200 bg-slate-50/70 px-2 py-1.5 shrink-0">
        <div className="flex items-center gap-0.5 flex-1 min-w-0">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap flex-1 min-w-0 ${
                  active
                    ? 'bg-white text-blue-800 shadow-2xs border border-slate-200'
                    : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 border border-transparent'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span className="rounded bg-blue-100 px-1 text-[9px] font-mono text-blue-800 shrink-0">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 lg:hidden shrink-0"
            aria-label="Seitenleiste schließen"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Tab-Inhalt */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 select-text">
        {activeTab === 'outline' && (
          <div className="space-y-2">
            {outline.length > 0 ? (
              renderOutlineNodes(outline)
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center space-y-2">
                <FileText className="h-6 w-6 text-slate-400 mx-auto" />
                <p className="text-xs font-semibold text-slate-700">
                  Kein Inhaltsverzeichnis im PDF hinterlegt
                </p>
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Dieses Dokument enthält keine PDF-Lesezeichen. Du kannst direkt per Seitenzahl
                  navigieren ({pageCount} Seiten).
                </p>
                {pageCount > 0 && (
                  <div className="pt-2 flex flex-wrap justify-center gap-1">
                    {Array.from({ length: Math.min(pageCount, 30) }, (_, idx) => {
                      const cnt = itemsByPage.get(idx) || 0;
                      const isCurrent = idx === currentPageIndex;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onJumpToPage(idx)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[11px] transition-colors ${
                            isCurrent
                              ? 'border-blue-400 bg-blue-50 text-blue-800 font-semibold'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <span>{formatPageLabel(idx, pageLabels)}</span>
                          {cnt > 0 && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />}
                        </button>
                      );
                    })}
                    {pageCount > 30 && (
                      <span className="self-center px-1 text-[10px] text-slate-400">
                        … +{pageCount - 30}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'annotations' && (
          <div className="space-y-3">
            {/* Semantischer Farbfilter + Umbenennen */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500">
                  Nach Farbe filtern
                </span>
                {onUpdateColorLabel && (
                  <button
                    type="button"
                    onClick={() => setEditingColors((v) => !v)}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-blue-700 hover:bg-blue-50"
                  >
                    {editingColors ? (
                      <>
                        <Check className="h-3 w-3" />
                        <span>Fertig</span>
                      </>
                    ) : (
                      <>
                        <Pencil className="h-3 w-3" />
                        <span>Bedeutungen</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {editingColors && onUpdateColorLabel ? (
                <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2">
                  {SEMANTIC_COLOR_PRESETS.map((preset) => (
                    <div key={preset.id} className="flex items-center gap-2">
                      <span
                        className="h-3.5 w-3.5 rounded-full shrink-0 border border-slate-300"
                        style={{ backgroundColor: preset.swatchHex }}
                      />
                      <input
                        type="text"
                        value={customColorLabels?.[preset.id] ?? preset.defaultLabel}
                        onChange={(e) => onUpdateColorLabel(preset.id, e.target.value)}
                        className="flex-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-blue-500 focus:outline-none"
                        placeholder={preset.defaultLabel}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => onColorFilterChange('all')}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                      selectedColorFilter === 'all'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Alle
                  </button>
                  {SEMANTIC_COLOR_PRESETS.map((preset) => {
                    const label = customColorLabels?.[preset.id] || preset.defaultLabel;
                    const active = selectedColorFilter === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onColorFilterChange(active ? 'all' : preset.id)}
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? preset.chipActiveClass
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                        title={label}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: preset.swatchHex }}
                        />
                        <span className="truncate max-w-[120px]">{label.split('/')[0].trim()}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Tag-Filter */}
            {allTags.length > 0 && (
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                  <Tag className="h-3 w-3" />
                  <span>Tags</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {allTags.map((tag) => {
                    const active = selectedTagFilter === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => onTagFilterChange(active ? null : tag)}
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium transition-colors ${
                          active
                            ? 'border-blue-400 bg-blue-100 text-blue-900'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        #{tag}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Trefferliste: Highlights + Snapshots */}
            {filteredHighlights.length === 0 && filteredSnapshots.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center space-y-1.5">
                <Highlighter className="h-6 w-6 text-slate-400 mx-auto" />
                <p className="text-xs font-semibold text-slate-700">
                  {totalAnnotationsCount === 0
                    ? 'Noch keine Markierungen vorhanden'
                    : 'Keine Treffer für den aktuellen Filter'}
                </p>
                <p className="text-[11px] leading-relaxed text-slate-500">
                  {totalAnnotationsCount === 0
                    ? 'Markiere Text direkt im PDF oder nutze das Snapshot-Werkzeug für Abbildungen und Formeln.'
                    : 'Setze den Farb- oder Tag-Filter zurück, um alle Markierungen zu sehen.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredHighlights.map((h) => {
                  const preset = getSemanticColorPreset(h.colorId);
                  return (
                    <div
                      key={h.id}
                      className={`rounded-xl border ${preset.borderClass} bg-white p-2.5 space-y-1.5 hover:shadow-xs transition-shadow`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold ${preset.bgClass} ${preset.textClass}`}
                        >
                          {customColorLabels?.[preset.id] || preset.defaultLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => onJumpToHighlight(h)}
                          className="font-mono font-semibold text-blue-700 hover:underline"
                          title="Direkt zur Textstelle springen"
                        >
                          {formatPageRef(h.pageIndex, pageLabels)}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onJumpToHighlight(h)}
                        className="block w-full text-left text-xs leading-relaxed text-slate-800 line-clamp-4"
                      >
                        „{h.text}“
                      </button>

                      {h.comment && (
                        <p className="rounded bg-slate-50 px-2 py-1 text-[11px] text-slate-600 italic">
                          {h.comment}
                        </p>
                      )}

                      {h.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {h.tags.map((t) => (
                            <span
                              key={t}
                              className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9px] text-slate-600"
                            >
                              #{t}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-1 pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => onQuoteHighlight(h)}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 hover:bg-blue-50"
                          title="Als Zitat in Notizen übernehmen"
                        >
                          <MessageSquareQuote className="h-3 w-3" />
                          <span>Zitat</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteHighlight(h.id)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                          title="Markierung löschen"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                {filteredSnapshots.map((snap) => (
                  <div
                    key={snap.id}
                    className="rounded-xl border border-sky-200 bg-white p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="inline-flex items-center gap-1 rounded bg-sky-100 px-1.5 py-0.5 font-semibold text-sky-900">
                        <Camera className="h-3 w-3" />
                        <span>Snapshot</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onJumpToPage(snap.pageIndex)}
                        className="font-mono font-semibold text-blue-700 hover:underline"
                      >
                        {formatPageRef(snap.pageIndex, pageLabels)}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onJumpToPage(snap.pageIndex)}
                      className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                    >
                      <img
                        src={snap.imageDataUrl}
                        alt={snap.caption || `Snapshot Seite ${snap.pageIndex + 1}`}
                        className="max-h-32 w-full object-contain"
                      />
                    </button>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] text-slate-600">{snap.caption}</span>
                      <button
                        type="button"
                        onClick={() => onDeleteSnapshot(snap.id)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700 shrink-0"
                        title="Snapshot löschen"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'search' && (
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="PDF-Text, Notizen & #Tags durchsuchen…"
                className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>

            {/* Quellen-Filter */}
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'all', label: 'Alle' },
                  { id: 'pdf', label: 'PDF' },
                  { id: 'highlights', label: 'Markierungen' },
                  { id: 'notes', label: 'Notizen' },
                  { id: 'tags', label: 'Tags' },
                ] as const
              ).map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => onSearchSourceFilterChange(src.id)}
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                    searchSourceFilter === src.id
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {src.label}
                </button>
              ))}
            </div>

            {/* PDF-Volltext-Index-Status */}
            {isIndexingPdf && indexProgress ? (
              <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] text-blue-900">
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                <span>
                  Volltext wird lokal indexiert ({indexProgress.current}/{indexProgress.total} S.)
                </span>
              </div>
            ) : !pdfIndexed ? (
              <button
                type="button"
                onClick={onTriggerIndexPdf}
                className="w-full rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 transition-colors"
              >
                PDF-Volltext jetzt lokal indexieren
              </button>
            ) : null}

            {/* Ergebnisse */}
            {!searchQuery.trim() ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center space-y-1.5">
                <Search className="h-5 w-5 text-slate-400 mx-auto" />
                <p className="text-xs font-semibold text-slate-700">
                  Kombinierte lokale Suche
                </p>
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Gib einen Suchbegriff oder <span className="font-mono">#tag</span> ein, um
                  PDF-Seiten, Markierungen und Notizen gleichzeitig zu durchsuchen.
                </p>
              </div>
            ) : searchResults.length === 0 ? (
              <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                Keine Treffer für „{searchQuery}“.
              </p>
            ) : (
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold text-slate-500 px-0.5">
                  {searchResults.length} Treffer
                </div>
                {searchResults.map((res) => {
                  const badgeStyle =
                    res.source === 'pdf'
                      ? 'bg-slate-100 text-slate-700'
                      : res.source === 'highlights'
                      ? 'bg-amber-100 text-amber-900'
                      : res.source === 'notes'
                      ? 'bg-blue-100 text-blue-900'
                      : 'bg-emerald-100 text-emerald-900';

                  const Icon =
                    res.source === 'pdf'
                      ? FileText
                      : res.source === 'highlights'
                      ? Highlighter
                      : res.source === 'notes'
                      ? NotebookPen
                      : Tag;

                  // Sicheres React-Highlighting ohne dangerouslySetInnerHTML
                  const lower = res.snippet.toLowerCase();
                  const hitIdx = lower.indexOf(res.matchTerm.toLowerCase());
                  const snippetContent =
                    hitIdx >= 0 ? (
                      <>
                        {res.snippet.slice(0, hitIdx)}
                        <mark className="rounded bg-amber-200/80 px-0.5 text-slate-900 font-medium">
                          {res.snippet.slice(hitIdx, hitIdx + res.matchTerm.length)}
                        </mark>
                        {res.snippet.slice(hitIdx + res.matchTerm.length)}
                      </>
                    ) : (
                      res.snippet
                    );

                  return (
                    <button
                      key={res.id}
                      type="button"
                      onClick={() => onSelectSearchResult(res)}
                      className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-left hover:border-blue-300 hover:bg-blue-50/20 transition-colors space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold ${badgeStyle}`}
                        >
                          <Icon className="h-2.5 w-2.5" />
                          <span>{res.title}</span>
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-slate-700">
                        {snippetContent}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
