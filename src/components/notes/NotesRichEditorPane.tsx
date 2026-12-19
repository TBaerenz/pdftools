import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import { TextStyle } from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import {
  ArrowRight,
  Bold,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Sigma,
  Tag,
  Underline as UnderlineIcon,
} from 'lucide-react';
import { AnchorMark } from '../editor/AnchorMarkExtension';
import { PlaceholderExtension } from '../editor/PlaceholderExtension';
import { DeepLinkExtension } from './extensions/DeepLinkExtension';
import { SnapshotImageExtension } from './extensions/SnapshotImageExtension';
import { FormulaBlockExtension } from './extensions/FormulaBlockExtension';
import { CollapsibleHeadingExtension } from './extensions/CollapsibleHeadingExtension';
import { ensureHtmlContent } from './notesEditorHelpers';
import type {
  PdfNotesHighlight,
  PdfNotesMode,
  PdfNotesSnapshot,
} from '../../types/tools';

const MATH_SYMBOLS = ['α', 'β', 'γ', 'λ', 'μ', 'σ', '∑', '∫', '√', '≈', '≠', '≤', '≥', '±', '→', '∈', '∀', '∃'];

export interface DeepLinkJumpPayload {
  pageIndex: number;
  highlightId?: string | null;
  snapshotId?: string | null;
}

export interface NotesStartArrowDragInfo {
  anchorId: string;
  anchorText: string;
  startClientX: number;
  startClientY: number;
  applyAnchorMark: () => void;
}

export interface NotesRichEditorHandle {
  insertQuote: (
    highlight: PdfNotesHighlight,
    citationText: string,
    roleLabel: string
  ) => void;
  insertSnapshot: (snapshot: PdfNotesSnapshot) => void;
  insertPageLink: (pageIndex: number) => void;
  scrollToHighlightLink: (highlightId: string) => boolean;
  getAnchorElement: (anchorId: string) => HTMLElement | null;
  removeAnchorMarkById: (anchorId: string) => void;
}

interface TagSuggestState {
  from: number;
  to: number;
  query: string;
  top: number;
  left: number;
  activeIdx: number;
}

interface NotesRichEditorPaneProps {
  notesMode: PdfNotesMode;
  currentPageIndex: number;
  documentHtml: string;
  pageNotesHtml: string[];
  loadVersion: number;
  availableTags: string[];
  arrowsEnabled: boolean;
  onToggleArrows?: () => void;
  onDocumentHtmlChange: (html: string) => void;
  onPageNoteHtmlChange: (pageIndex: number, html: string) => void;
  onJumpToDeepLink: (payload: DeepLinkJumpPayload) => void;
  onStartArrowDrag?: (info: NotesStartArrowDragInfo) => void;
  onEditorScroll?: () => void;
}

export const NotesRichEditorPane = React.forwardRef<
  NotesRichEditorHandle,
  NotesRichEditorPaneProps
>(
  (
    {
      notesMode,
      currentPageIndex,
      documentHtml,
      pageNotesHtml,
      loadVersion,
      availableTags,
      arrowsEnabled,
      onToggleArrows,
      onDocumentHtmlChange,
      onPageNoteHtmlChange,
      onJumpToDeepLink,
      onStartArrowDrag,
      onEditorScroll,
    },
    ref
  ) => {
    const scrollWrapperRef = useRef<HTMLDivElement | null>(null);
    const [symbolPaletteOpen, setSymbolPaletteOpen] = useState(false);
    const [tagSuggest, setTagSuggest] = useState<TagSuggestState | null>(null);

    const modeRef = useRef<PdfNotesMode>(notesMode);
    const pageIndexRef = useRef<number>(currentPageIndex);
    const onDocChangeRef = useRef(onDocumentHtmlChange);
    const onPageChangeRef = useRef(onPageNoteHtmlChange);
    const onJumpRef = useRef(onJumpToDeepLink);
    const availableTagsRef = useRef(availableTags);

    useEffect(() => {
      modeRef.current = notesMode;
      pageIndexRef.current = currentPageIndex;
      onDocChangeRef.current = onDocumentHtmlChange;
      onPageChangeRef.current = onPageNoteHtmlChange;
      onJumpRef.current = onJumpToDeepLink;
      availableTagsRef.current = availableTags;
    });

    const filteredTags = tagSuggest
      ? availableTags.filter((t) =>
          t.toLowerCase().includes(tagSuggest.query.toLowerCase())
        )
      : [];

    const tagSuggestRef = useRef<TagSuggestState | null>(null);
    const filteredTagsRef = useRef<string[]>([]);
    useEffect(() => {
      tagSuggestRef.current = tagSuggest;
      filteredTagsRef.current = filteredTags;
    }, [tagSuggest, filteredTags]);

    const applyContentValue = useCallback((html: string) => {
      if (modeRef.current === 'document') {
        onDocChangeRef.current(html);
      } else {
        onPageChangeRef.current(pageIndexRef.current, html);
      }
    }, []);

    const activeRawHtml =
      notesMode === 'document' ? documentHtml : pageNotesHtml[currentPageIndex] || '';

    const editor = useEditor({
      extensions: [
        StarterKit.configure({
          heading: { levels: [1, 2, 3] },
        }),
        Underline,
        TextStyle,
        Color,
        Highlight.configure({ multicolor: true }),
        AnchorMark,
        DeepLinkExtension,
        SnapshotImageExtension,
        FormulaBlockExtension,
        CollapsibleHeadingExtension,
        PlaceholderExtension.configure({
          placeholder:
            'Notizen mit Markdown (#, ##, - , > , **fett**), #Tags oder Zitaten aus dem PDF erstellen…',
        }),
      ],
      content: ensureHtmlContent(activeRawHtml),
      editorProps: {
        attributes: {
          class: 'notes-tiptap-editor min-h-[300px] px-4 py-3',
        },
        handleDOMEvents: {
          click: (_view, event) => {
            const target = event.target as HTMLElement | null;
            const pill = target?.closest('[data-deep-link]') as HTMLElement | null;
            if (!pill) return false;
            event.preventDefault();
            event.stopPropagation();
            const pIdx = Number(pill.getAttribute('data-page-index'));
            const highlightId = pill.getAttribute('data-highlight-id');
            const snapshotId = pill.getAttribute('data-snapshot-id');
            if (Number.isFinite(pIdx)) {
              onJumpRef.current({ pageIndex: pIdx, highlightId, snapshotId });
            }
            return true;
          },
          keydown: (view, event) => {
            // Tag-Autocomplete Tastatursteuerung
            const curSuggest = tagSuggestRef.current;
            const suggestions = filteredTagsRef.current;
            if (curSuggest && suggestions.length > 0) {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setTagSuggest((prev) =>
                  prev ? { ...prev, activeIdx: (prev.activeIdx + 1) % suggestions.length } : null
                );
                return true;
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                setTagSuggest((prev) =>
                  prev
                    ? {
                        ...prev,
                        activeIdx:
                          (prev.activeIdx - 1 + suggestions.length) % suggestions.length,
                      }
                    : null
                );
                return true;
              }
              if (event.key === 'Enter' || event.key === 'Tab') {
                event.preventDefault();
                const chosen = suggestions[curSuggest.activeIdx] || suggestions[0];
                if (chosen) {
                  view.dispatch(
                    view.state.tr.insertText(`#${chosen} `, curSuggest.from, curSuggest.to)
                  );
                }
                setTagSuggest(null);
                return true;
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                setTagSuggest(null);
                return true;
              }
            }

            // Tab / Shift+Tab zum Ein-/Ausrücken von Listenpunkten
            if (event.key === 'Tab') {
              const ed = editorRef.current;
              if (ed && (ed.isActive('bulletList') || ed.isActive('orderedList'))) {
                event.preventDefault();
                if (event.shiftKey) {
                  ed.chain().focus().liftListItem('listItem').run();
                } else {
                  ed.chain().focus().sinkListItem('listItem').run();
                }
                return true;
              }
            }
            return false;
          },
        },
      },
      onUpdate: ({ editor: ed }) => {
        applyContentValue(ed.isEmpty ? '' : ed.getHTML());

        // Prüfe auf aktiven #Tag-Token vor dem Cursor für Auto-Vervollständigung
        const { from, to } = ed.state.selection;
        if (from !== to || availableTagsRef.current.length === 0) {
          setTagSuggest(null);
          return;
        }
        const $pos = ed.state.doc.resolve(from);
        const textBefore = $pos.parent.textBetween(0, $pos.parentOffset, '\n', '\0');
        const match = textBefore.match(/(?:^|\s)(#[\p{L}\p{N}_-]{0,30})$/u);
        if (!match) {
          setTagSuggest(null);
          return;
        }
        const token = match[1];
        const query = token.slice(1);
        const startPos = from - token.length;
        const hasMatch = availableTagsRef.current.some((t) =>
          t.toLowerCase().includes(query.toLowerCase())
        );
        if (!hasMatch) {
          setTagSuggest(null);
          return;
        }

        const wrapper = scrollWrapperRef.current;
        if (!wrapper) return;
        try {
          const coords = ed.view.coordsAtPos(from);
          const rect = wrapper.getBoundingClientRect();
          setTagSuggest({
            from: startPos,
            to: from,
            query,
            top: Math.max(8, coords.bottom - rect.top + wrapper.scrollTop + 4),
            left: Math.max(8, Math.min(rect.width - 200, coords.left - rect.left)),
            activeIdx: 0,
          });
        } catch {
          setTagSuggest(null);
        }
      },
    });

    const editorRef = useRef(editor);
    useEffect(() => {
      editorRef.current = editor;
    }, [editor]);

    // Synchronisiere Editor-Inhalt beim Wechsel zwischen Gesamtdokument/Seiten-Sync, Seitenwechsel oder Projekt-Laden
    const prevSyncKeyRef = useRef<string>(`${loadVersion}|${notesMode}|${currentPageIndex}`);
    useEffect(() => {
      if (!editor) return;
      const syncKey =
        notesMode === 'document'
          ? `${loadVersion}|document`
          : `${loadVersion}|page-sync|${currentPageIndex}`;
      if (syncKey !== prevSyncKeyRef.current) {
        prevSyncKeyRef.current = syncKey;
        const nextHtml = ensureHtmlContent(activeRawHtml);
        editor.commands.setContent(nextHtml, { emitUpdate: false });
        setTagSuggest(null);
      }
    }, [editor, loadVersion, notesMode, currentPageIndex, activeRawHtml]);

    const applyTagSuggestion = (tag: string) => {
      if (!editor || !tagSuggest) return;
      editor
        .chain()
        .focus()
        .command(({ tr }) => {
          tr.insertText(`#${tag} `, tagSuggest.from, tagSuggest.to);
          return true;
        })
        .run();
      setTagSuggest(null);
    };

    const triggerArrowFromSelection = (e: React.PointerEvent) => {
      if (!editor || !onStartArrowDrag) return;
      e.preventDefault();
      e.stopPropagation();

      const { from, to } = editor.state.selection;
      let selFrom = from;
      let selTo = to;
      if (from === to) {
        const $pos = editor.state.doc.resolve(from);
        const txt = $pos.parent.textContent;
        const off = $pos.parentOffset;
        let s = off;
        let end = off;
        while (s > 0 && /\S/.test(txt[s - 1])) s--;
        while (end < txt.length && /\S/.test(txt[end])) end++;
        const blockStart = $pos.start();
        selFrom = blockStart + s;
        selTo = blockStart + end;
      }

      const selectedText = editor.state.doc.textBetween(selFrom, selTo, ' ').trim();
      if (!selectedText) return;

      const anchorId = `anc_${crypto.randomUUID().slice(0, 8)}`;
      onStartArrowDrag({
        anchorId,
        anchorText: selectedText,
        startClientX: e.clientX,
        startClientY: e.clientY,
        applyAnchorMark: () => {
          const markType = editor.state.schema.marks.anchorMark;
          if (!markType) return;
          const tr = editor.state.tr
            .setSelection(TextSelection.create(editor.state.doc, selFrom, selTo))
            .addMark(selFrom, selTo, markType.create({ anchorId }));
          editor.view.dispatch(tr);
          applyContentValue(editor.isEmpty ? '' : editor.getHTML());
        },
      });
    };

    useImperativeHandle(ref, () => ({
      insertQuote: (highlight, citationText, roleLabel) => {
        if (!editor) return;
        const pageNum = highlight.pageIndex + 1;
        const metaParagraphContent: unknown[] = [
          { type: 'text', text: `${citationText} · ${roleLabel} ` },
          {
            type: 'deepLink',
            attrs: {
              pageIndex: highlight.pageIndex,
              highlightId: highlight.id,
              label: `S. ${pageNum}`,
            },
          },
        ];
        if (highlight.tags.length > 0) {
          metaParagraphContent.push({
            type: 'text',
            text: ` ${highlight.tags.map((t) => `#${t}`).join(' ')}`,
          });
        }

        const contentToInsert: unknown[] = [
          {
            type: 'blockquote',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: `„${highlight.text}“` }],
              },
              {
                type: 'paragraph',
                content: metaParagraphContent,
              },
            ],
          },
        ];

        if (highlight.comment) {
          contentToInsert.push({
            type: 'paragraph',
            content: [
              { type: 'text', marks: [{ type: 'bold' }], text: 'Kommentar: ' },
              { type: 'text', text: highlight.comment },
            ],
          });
        }
        contentToInsert.push({ type: 'paragraph' });

        editor
          .chain()
          .focus('end')
          .insertContent(contentToInsert as Parameters<typeof editor.commands.insertContent>[0])
          .run();
      },
      insertSnapshot: (snapshot) => {
        if (!editor) return;
        editor
          .chain()
          .focus('end')
          .insertNotesSnapshot({
            snapshotId: snapshot.id,
            pageIndex: snapshot.pageIndex,
            src: snapshot.imageDataUrl,
            caption: snapshot.caption || `Abbildung / Bereich (S. ${snapshot.pageIndex + 1})`,
          })
          .run();
      },
      insertPageLink: (pageIndex) => {
        if (!editor) return;
        editor
          .chain()
          .focus()
          .insertDeepLink({ pageIndex, label: `S. ${pageIndex + 1}` })
          .insertContent(' ')
          .run();
      },
      scrollToHighlightLink: (highlightId) => {
        const wrapper = scrollWrapperRef.current;
        if (!wrapper) return false;
        const el = wrapper.querySelector(
          `[data-deep-link][data-highlight-id="${highlightId}"]`
        ) as HTMLElement | null;
        if (!el) return false;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.remove('notes-deeplink-pulse');
        // Reflow erzwingen, damit die Animation erneut läuft
        void el.offsetWidth;
        el.classList.add('notes-deeplink-pulse');
        return true;
      },
      getAnchorElement: (anchorId) => {
        const wrapper = scrollWrapperRef.current;
        if (!wrapper) return null;
        return wrapper.querySelector(`[data-anchor-id="${anchorId}"]`) as HTMLElement | null;
      },
      removeAnchorMarkById: (anchorId) => {
        if (!editor) return;
        const { state, view } = editor;
        const markType = state.schema.marks.anchorMark;
        if (!markType) return;
        let tr = state.tr;
        state.doc.descendants((node, pos) => {
          if (!node.isText) return;
          const matching = node.marks.find(
            (m) => m.type === markType && m.attrs.anchorId === anchorId
          );
          if (matching) {
            tr = tr.removeMark(pos, pos + node.nodeSize, matching);
          }
        });
        if (tr.docChanged) {
          view.dispatch(tr);
          applyContentValue(editor.isEmpty ? '' : editor.getHTML());
        }
      },
    }));

    const toolbarBtnClass = (active?: boolean) =>
      `rounded p-1.5 transition-colors ${
        active
          ? 'bg-blue-50 text-blue-800'
          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      }`;

    return (
      <div className="flex flex-1 min-h-0 flex-col bg-white">
        {/* Strukturierte Formatierungs- & Outliner-Leiste */}
        <div className="relative flex flex-wrap items-center gap-0.5 border-b border-slate-200 bg-slate-50/70 px-2.5 py-1.5 shrink-0">
          <button
            type="button"
            onClick={() => editor?.chain().focus().toggleBold().run()}
            className={toolbarBtnClass(editor?.isActive('bold'))}
            title="Fett (Strg+B)"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor?.chain().focus().toggleItalic().run()}
            className={toolbarBtnClass(editor?.isActive('italic'))}
            title="Kursiv (Strg+I)"
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor?.chain().focus().toggleUnderline().run()}
            className={toolbarBtnClass(editor?.isActive('underline'))}
            title="Unterstrichen"
          >
            <UnderlineIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              editor?.chain().focus().toggleHighlight({ color: '#fef08a' }).run()
            }
            className={toolbarBtnClass(editor?.isActive('highlight'))}
            title="Gelb hervorheben"
          >
            <Highlighter className="h-3.5 w-3.5" />
          </button>

          <span className="mx-1 h-4 w-px bg-slate-300" aria-hidden="true" />

          <button
            type="button"
            onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
            className={toolbarBtnClass(editor?.isActive('heading', { level: 1 }))}
            title="Überschrift 1 (einklappbar, Markdown: # )"
          >
            <Heading1 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
            className={toolbarBtnClass(editor?.isActive('heading', { level: 2 }))}
            title="Überschrift 2 (einklappbar, Markdown: ## )"
          >
            <Heading2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
            className={toolbarBtnClass(editor?.isActive('heading', { level: 3 }))}
            title="Überschrift 3 (einklappbar, Markdown: ### )"
          >
            <Heading3 className="h-3.5 w-3.5" />
          </button>

          <span className="mx-1 h-4 w-px bg-slate-300" aria-hidden="true" />

          <button
            type="button"
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
            className={toolbarBtnClass(editor?.isActive('bulletList'))}
            title="Aufzählung (Tab zum Einrücken, Markdown: - )"
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            className={toolbarBtnClass(editor?.isActive('orderedList'))}
            title="Nummerierte Liste (Tab zum Einrücken)"
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor?.chain().focus().toggleBlockquote().run()}
            className={toolbarBtnClass(editor?.isActive('blockquote'))}
            title="Zitatblock (Markdown: > )"
          >
            <Quote className="h-3.5 w-3.5" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (!editor) return;
                if (editor.isActive('formulaBlock')) {
                  setSymbolPaletteOpen((o) => !o);
                } else {
                  editor.chain().focus().insertFormulaBlock('').run();
                  setSymbolPaletteOpen(true);
                }
              }}
              className={toolbarBtnClass(editor?.isActive('formulaBlock') || symbolPaletteOpen)}
              title="Formelblock (LaTeX / Mathe-Symbole)"
            >
              <Sigma className="h-3.5 w-3.5" />
            </button>
            {symbolPaletteOpen && (
              <div className="absolute left-0 top-full mt-1 z-30 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-slate-500">
                  <span>Mathe-Symbole einfügen</span>
                  <button
                    type="button"
                    onClick={() => setSymbolPaletteOpen(false)}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    ✕
                  </button>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {MATH_SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => editor?.chain().focus().insertContent(sym).run()}
                      className="rounded border border-slate-200 bg-slate-50 py-1 font-mono text-xs text-slate-800 hover:bg-blue-50 hover:border-blue-300"
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <span className="mx-1 h-4 w-px bg-slate-300" aria-hidden="true" />

          <button
            type="button"
            onClick={() =>
              editor
                ?.chain()
                .focus()
                .insertDeepLink({
                  pageIndex: currentPageIndex,
                  label: `S. ${currentPageIndex + 1}`,
                })
                .insertContent(' ')
                .run()
            }
            className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-mono font-semibold text-blue-800 hover:bg-blue-100"
            title={`Klickbare Sprungmarke zu Seite ${currentPageIndex + 1} einfügen`}
          >
            <Link2 className="h-3 w-3" />
            <span>[S. {currentPageIndex + 1}]</span>
          </button>

          {notesMode === 'page-sync' && onToggleArrows && (
            <button
              type="button"
              onClick={onToggleArrows}
              className={`ml-0.5 inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                arrowsEnabled
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
              title="Visuelle Verbindungspfeile im Seiten-Sync-Modus ein- oder ausblenden"
            >
              <ArrowRight className="h-3 w-3" />
              <span>Pfeile</span>
            </button>
          )}

          {notesMode === 'page-sync' && arrowsEnabled && onStartArrowDrag && (
            <button
              type="button"
              onPointerDown={triggerArrowFromSelection}
              className="inline-flex items-center gap-1 rounded-md bg-blue-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-800 cursor-grab active:cursor-grabbing select-none"
              title="Wort in den Notizen markieren, dann hier gedrückt halten und auf eine PDF-Stelle ziehen"
            >
              <span>Pfeil ziehen</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Kontextzeile */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-white px-3.5 py-1 text-[10px] text-slate-500 shrink-0">
          <span>
            {notesMode === 'document'
              ? 'Gesamtdokument · Überschriften per ▾/▸ einklappbar · # für Tags'
              : `Seiten-Sync · Notizen zu Seite ${currentPageIndex + 1}`}
          </span>
          {availableTags.length > 0 && (
            <span className="inline-flex items-center gap-1 font-mono text-slate-400">
              <Tag className="h-2.5 w-2.5" />
              <span>{availableTags.length} Tags</span>
            </span>
          )}
        </div>

        {/* Scrollbarer Editor-Bereich */}
        <div
          ref={scrollWrapperRef}
          onScroll={onEditorScroll}
          className="relative flex-1 min-h-0 overflow-y-auto bg-white"
        >
          <EditorContent editor={editor} />

          {/* #Tag Auto-Vervollständigung */}
          {tagSuggest && filteredTags.length > 0 && (
            <div
              role="listbox"
              aria-label="Tag-Vorschläge"
              style={{ top: tagSuggest.top, left: tagSuggest.left }}
              className="absolute z-40 w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-xl"
            >
              <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 border-b border-slate-100">
                Tags einfügen
              </div>
              {filteredTags.slice(0, 8).map((tag, idx) => (
                <button
                  key={tag}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyTagSuggestion(tag);
                  }}
                  className={`flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left font-mono text-xs transition-colors ${
                    idx === tagSuggest.activeIdx
                      ? 'bg-blue-50 text-blue-800 font-semibold'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Tag className="h-3 w-3 text-slate-400 shrink-0" />
                  <span className="truncate">#{tag}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }
);

NotesRichEditorPane.displayName = 'NotesRichEditorPane';
