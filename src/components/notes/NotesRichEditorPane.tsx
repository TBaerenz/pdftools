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
  Trash2,
  Underline as UnderlineIcon,
} from 'lucide-react';
import { AnchorMark } from '../editor/AnchorMarkExtension';
import { PlaceholderExtension } from '../editor/PlaceholderExtension';
import { DeepLinkExtension } from './extensions/DeepLinkExtension';
import { SnapshotImageExtension } from './extensions/SnapshotImageExtension';
import { FormulaBlockExtension } from './extensions/FormulaBlockExtension';
import { CollapsibleHeadingExtension } from './extensions/CollapsibleHeadingExtension';
import { ensureHtmlContent } from './notesEditorHelpers';
import {
  findPageIndexByLabel,
  formatPageLabel,
  formatPageRef,
  parseTypedPageReference,
} from './pageLabels';
import type {
  PdfNotesHighlight,
  PdfNotesSnapshot,
} from '../../types/tools';

const MATH_SYMBOLS = ['α', 'β', 'γ', 'λ', 'μ', 'σ', '∑', '∫', '√', '≈', '≠', '≤', '≥', '±', '→', '∈', '∀', '∃'];
const PAGE_SECTION_COLORS = ['#2563eb', '#0d9488', '#6366f1', '#d97706', '#7c3aed'];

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
  syncDeepLinkLabels: (nextLabels: string[]) => void;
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

interface DeepLinkEditState {
  pos: number;
  nodeSize: number;
  originalPageIndex: number;
  pageInput: string;
  labelInput: string;
  customLabelTouched: boolean;
  top: number;
  left: number;
  error: string | null;
}

interface PageSectionBar {
  key: string;
  pageIndex: number;
  label: string;
  top: number;
  height: number;
  color: string;
}

interface NotesRichEditorPaneProps {
  currentPageIndex: number;
  pageCount?: number;
  pageLabels?: string[];
  documentHtml: string;
  loadVersion: number;
  availableTags: string[];
  arrowsEnabled: boolean;
  onToggleArrows?: () => void;
  onDocumentHtmlChange: (html: string) => void;
  onJumpToDeepLink: (payload: DeepLinkJumpPayload) => void;
  onStartArrowDrag?: (info: NotesStartArrowDragInfo) => void;
  onEditorScroll?: () => void;
  onNotify?: (message: string) => void;
}

export const NotesRichEditorPane = React.forwardRef<
  NotesRichEditorHandle,
  NotesRichEditorPaneProps
>(
  (
    {
      currentPageIndex,
      pageCount,
      pageLabels,
      documentHtml,
      loadVersion,
      availableTags,
      arrowsEnabled,
      onToggleArrows,
      onDocumentHtmlChange,
      onJumpToDeepLink,
      onStartArrowDrag,
      onEditorScroll,
      onNotify,
    },
    ref
  ) => {
    const scrollWrapperRef = useRef<HTMLDivElement | null>(null);
    const linkEditPopoverRef = useRef<HTMLFormElement | null>(null);
    const [symbolPaletteOpen, setSymbolPaletteOpen] = useState(false);
    const [tagSuggest, setTagSuggest] = useState<TagSuggestState | null>(null);
    const [lineButtonTop, setLineButtonTop] = useState<number | null>(null);
    const [isGutterFlashing, setIsGutterFlashing] = useState(false);
    const [pageSections, setPageSections] = useState<PageSectionBar[]>([]);
    const [deepLinkEdit, setDeepLinkEdit] = useState<DeepLinkEditState | null>(null);

    const pageIndexRef = useRef<number>(currentPageIndex);
    const pageCountRef = useRef<number | undefined>(pageCount);
    const pageLabelsRef = useRef<string[] | undefined>(pageLabels);
    const onDocChangeRef = useRef(onDocumentHtmlChange);
    const onJumpRef = useRef(onJumpToDeepLink);
    const onNotifyRef = useRef(onNotify);
    const availableTagsRef = useRef(availableTags);

    useEffect(() => {
      pageIndexRef.current = currentPageIndex;
      pageCountRef.current = pageCount;
      pageLabelsRef.current = pageLabels;
      onDocChangeRef.current = onDocumentHtmlChange;
      onJumpRef.current = onJumpToDeepLink;
      onNotifyRef.current = onNotify;
      availableTagsRef.current = availableTags;
    });

    // Blinkt einmal auf, sobald der Nutzer die PDF-Seite wechselt
    const prevPageForFlashRef = useRef<number>(currentPageIndex);
    useEffect(() => {
      if (prevPageForFlashRef.current !== currentPageIndex) {
        prevPageForFlashRef.current = currentPageIndex;
        setIsGutterFlashing(false);
        const raf = window.requestAnimationFrame(() => {
          setIsGutterFlashing(true);
        });
        return () => window.cancelAnimationFrame(raf);
      }
      return undefined;
    }, [currentPageIndex]);

    const currentPageRefLabel = formatPageRef(currentPageIndex, pageLabels);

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
      onDocChangeRef.current(html);
    }, []);

    const resolveTotalPages = useCallback(() => {
      if (typeof pageCountRef.current === 'number' && pageCountRef.current > 0) {
        return pageCountRef.current;
      }
      if (pageLabelsRef.current && pageLabelsRef.current.length > 0) {
        return pageLabelsRef.current.length;
      }
      return 1;
    }, []);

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
      content: ensureHtmlContent(documentHtml),
      editorProps: {
        attributes: {
          class: 'notes-tiptap-editor min-h-[300px] pl-12 pr-4 py-3',
        },
        handleTextInput: (view, from, to, text) => {
          if (from !== to || !/^[\s,;:\]).]$/.test(text)) return false;
          const { state } = view;
          const $pos = state.doc.resolve(from);
          if ($pos.parent.type.name === 'formulaBlock' || $pos.parent.type.name === 'codeBlock') {
            return false;
          }
          const textBefore = $pos.parent.textBetween(0, $pos.parentOffset, '\n', '\0');
          const totalPages =
            typeof pageCountRef.current === 'number' && pageCountRef.current > 0
              ? pageCountRef.current
              : pageLabelsRef.current?.length || 1;
          const match = parseTypedPageReference(textBefore, pageLabelsRef.current, totalPages);
          if (!match) return false;

          const deepLinkType = state.schema.nodes.deepLink;
          if (!deepLinkType) return false;

          const replaceFrom = from - match.matchedText.length;
          const node = deepLinkType.create({
            pageIndex: match.pageIndex,
            label: match.label,
          });
          let tr = state.tr.replaceWith(replaceFrom, from, node);
          tr = tr.insertText(text);
          view.dispatch(tr);
          return true;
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
          contextmenu: (view, event) => {
            const target = event.target as HTMLElement | null;
            const pill = target?.closest('[data-deep-link]') as HTMLElement | null;
            if (!pill) return false;
            event.preventDefault();
            event.stopPropagation();

            let foundPos = -1;
            let foundNodeSize = 0;
            let foundAttrs: Record<string, unknown> | null = null;
            const docSize = view.state.doc.content.size;

            try {
              const domPos = view.posAtDOM(pill, 0);
              for (const c of [domPos, domPos - 1, domPos + 1]) {
                if (c < 0 || c > docSize) continue;
                const n = view.state.doc.nodeAt(c);
                if (n && n.type.name === 'deepLink') {
                  foundPos = c;
                  foundNodeSize = n.nodeSize;
                  foundAttrs = n.attrs;
                  break;
                }
              }
            } catch {
              // Fallback über Koordinaten
            }

            if (foundPos < 0) {
              const coordsPos = view.posAtCoords({ left: event.clientX, top: event.clientY });
              if (coordsPos) {
                for (const c of [coordsPos.pos, coordsPos.pos - 1, coordsPos.pos + 1]) {
                  if (c < 0 || c > docSize) continue;
                  const n = view.state.doc.nodeAt(c);
                  if (n && n.type.name === 'deepLink') {
                    foundPos = c;
                    foundNodeSize = n.nodeSize;
                    foundAttrs = n.attrs;
                    break;
                  }
                }
              }
            }

            if (foundPos < 0 || !foundAttrs) return false;

            const wrapper = scrollWrapperRef.current;
            const pillRect = pill.getBoundingClientRect();
            const wrapperRect = wrapper?.getBoundingClientRect();
            const top = wrapper && wrapperRect
              ? Math.max(8, pillRect.bottom - wrapperRect.top + wrapper.scrollTop + 6)
              : 16;
            const left = wrapper && wrapperRect
              ? Math.max(8, Math.min(Math.max(8, wrapperRect.width - 268), pillRect.left - wrapperRect.left))
              : 16;

            const pIdx = Number(foundAttrs.pageIndex) || 0;
            const currentLabel = String(
              foundAttrs.label || formatPageRef(pIdx, pageLabelsRef.current)
            );
            setTagSuggest(null);
            setDeepLinkEdit({
              pos: foundPos,
              nodeSize: foundNodeSize,
              originalPageIndex: pIdx,
              pageInput: formatPageLabel(pIdx, pageLabelsRef.current),
              labelInput: currentLabel,
              customLabelTouched: false,
              top,
              left,
              error: null,
            });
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

            // Backspace direkt hinter einem Seitenverweis löscht zuerst den gesamten Verweis
            if (event.key === 'Backspace') {
              const { selection } = view.state;
              if (selection.empty) {
                const { $from } = selection;
                const nodeBefore = $from.nodeBefore;
                if (nodeBefore && nodeBefore.type.name === 'deepLink') {
                  event.preventDefault();
                  const from = $from.pos - nodeBefore.nodeSize;
                  view.dispatch(view.state.tr.delete(from, $from.pos));
                  return true;
                }
              }
            }

            // Entfernen direkt vor einem Seitenverweis löscht ebenfalls zuerst den gesamten Verweis
            if (event.key === 'Delete') {
              const { selection } = view.state;
              if (selection.empty) {
                const { $from } = selection;
                const nodeAfter = $from.nodeAfter;
                if (nodeAfter && nodeAfter.type.name === 'deepLink') {
                  event.preventDefault();
                  view.dispatch(view.state.tr.delete($from.pos, $from.pos + nodeAfter.nodeSize));
                  return true;
                }
              }
            }

            // Enter direkt nach getipptem S.143 wandelt vor dem Zeilenumbruch automatisch um
            if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
              const { selection } = view.state;
              if (selection.empty) {
                const { $from } = selection;
                if (
                  $from.parent.type.name !== 'formulaBlock' &&
                  $from.parent.type.name !== 'codeBlock'
                ) {
                  const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\n', '\0');
                  const totalPages =
                    typeof pageCountRef.current === 'number' && pageCountRef.current > 0
                      ? pageCountRef.current
                      : pageLabelsRef.current?.length || 1;
                  const match = parseTypedPageReference(
                    textBefore,
                    pageLabelsRef.current,
                    totalPages
                  );
                  const deepLinkType = view.state.schema.nodes.deepLink;
                  if (match && deepLinkType) {
                    const replaceFrom = $from.pos - match.matchedText.length;
                    const node = deepLinkType.create({
                      pageIndex: match.pageIndex,
                      label: match.label,
                    });
                    view.dispatch(view.state.tr.replaceWith(replaceFrom, $from.pos, node));
                  }
                }
              }
            }

            // Tastenkombination Strg+Alt+P / Cmd+Option+P: Seitenverweis zur aktuellen Buchseite einfügen
            if (
              (event.ctrlKey || event.metaKey) &&
              event.altKey &&
              (event.code === 'KeyP' || event.key.toLowerCase() === 'p')
            ) {
              event.preventDefault();
              event.stopPropagation();
              const ed = editorRef.current;
              const pIdx = pageIndexRef.current;
              const refLabel = formatPageRef(pIdx, pageLabelsRef.current);
              if (ed) {
                ed.chain()
                  .focus()
                  .insertDeepLink({ pageIndex: pIdx, label: refLabel })
                  .insertContent(' ')
                  .run();
                onNotifyRef.current?.(`Seitenverweis [${refLabel}] eingefügt`);
              }
              return true;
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

    // Position des kleinen Seitenverweis-Buttons am Anfang der aktiven Zeile nachführen
    const updateLineGutterPosition = useCallback(() => {
      const ed = editorRef.current;
      const wrapper = scrollWrapperRef.current;
      if (!ed || !wrapper || ed.isDestroyed) return;
      try {
        const { from } = ed.state.selection;
        const coords = ed.view.coordsAtPos(from);
        const wrapperRect = wrapper.getBoundingClientRect();
        const top = coords.top - wrapperRect.top + wrapper.scrollTop + Math.max(0, (coords.bottom - coords.top - 22) / 2);
        setLineButtonTop(Math.max(8, top));
      } catch {
        // Fallback: ausblenden bis Fokus steht
      }
    }, []);

    // Vertikale Seitenzuweisungs-Linien anhand aller [data-deep-link] Anker im Editor berechnen
    const updatePageSections = useCallback(() => {
      const ed = editorRef.current;
      const wrapper = scrollWrapperRef.current;
      if (!ed || !wrapper || ed.isDestroyed) return;
      const dom = ed.view.dom as HTMLElement;
      const wrapperRect = wrapper.getBoundingClientRect();
      const editorRect = dom.getBoundingClientRect();
      const pills = Array.from(
        dom.querySelectorAll<HTMLElement>('[data-deep-link]')
      );

      if (pills.length === 0) {
        setPageSections([]);
        return;
      }

      const anchors: { pageIndex: number; label: string; top: number }[] = [];
      for (const pill of pills) {
        const pIdx = Number(pill.getAttribute('data-page-index'));
        if (!Number.isFinite(pIdx)) continue;
        const rect = pill.getBoundingClientRect();
        if (rect.height === 0 && rect.width === 0) continue;
        const top = rect.top - wrapperRect.top + wrapper.scrollTop;
        const label =
          pill.getAttribute('data-label') || formatPageRef(pIdx, pageLabelsRef.current);

        // Direkt aufeinanderfolgende Verweise auf dieselbe Seite zusammenfassen
        const last = anchors[anchors.length - 1];
        if (last && last.pageIndex === pIdx) continue;
        anchors.push({ pageIndex: pIdx, label, top });
      }

      if (anchors.length === 0) {
        setPageSections([]);
        return;
      }

      const editorBottom = Math.max(
        editorRect.bottom - wrapperRect.top + wrapper.scrollTop - 10,
        anchors[anchors.length - 1].top + 24
      );

      const bars: PageSectionBar[] = anchors.map((anchor, idx) => {
        const nextTop = idx < anchors.length - 1 ? anchors[idx + 1].top - 3 : editorBottom;
        const height = Math.max(18, nextTop - anchor.top);
        return {
          key: `sec_${idx}_${anchor.pageIndex}_${Math.round(anchor.top)}`,
          pageIndex: anchor.pageIndex,
          label: anchor.label,
          top: Math.max(4, anchor.top),
          height,
          color: PAGE_SECTION_COLORS[idx % PAGE_SECTION_COLORS.length],
        };
      });
      setPageSections(bars);
    }, []);

    useEffect(() => {
      if (!editor) return;
      updateLineGutterPosition();
      updatePageSections();
      const handleSync = () => {
        updateLineGutterPosition();
        updatePageSections();
      };
      editor.on('selectionUpdate', handleSync);
      editor.on('update', handleSync);
      editor.on('focus', handleSync);
      window.addEventListener('resize', handleSync);

      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(handleSync);
        ro.observe(editor.view.dom);
        if (scrollWrapperRef.current) ro.observe(scrollWrapperRef.current);
      }
      return () => {
        editor.off('selectionUpdate', handleSync);
        editor.off('update', handleSync);
        editor.off('focus', handleSync);
        window.removeEventListener('resize', handleSync);
        ro?.disconnect();
      };
    }, [editor, updateLineGutterPosition, updatePageSections]);

    // Synchronisiere Editor-Inhalt beim Laden eines Projekts
    const prevLoadVersionRef = useRef<number>(loadVersion);
    useEffect(() => {
      if (!editor) return;
      if (loadVersion !== prevLoadVersionRef.current) {
        prevLoadVersionRef.current = loadVersion;
        editor.commands.setContent(ensureHtmlContent(documentHtml), { emitUpdate: false });
        setTagSuggest(null);
        window.requestAnimationFrame(updatePageSections);
      }
    }, [editor, loadVersion, documentHtml, updatePageSections]);

    // Schließt Seitenverweis-Bearbeitungs-Popover bei Escape oder Außenklick
    useEffect(() => {
      if (!deepLinkEdit) return;
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setDeepLinkEdit(null);
      };
      const onMouseDown = (e: MouseEvent) => {
        if (
          linkEditPopoverRef.current &&
          !linkEditPopoverRef.current.contains(e.target as Node)
        ) {
          setDeepLinkEdit(null);
        }
      };
      document.addEventListener('keydown', onKey);
      document.addEventListener('mousedown', onMouseDown);
      return () => {
        document.removeEventListener('keydown', onKey);
        document.removeEventListener('mousedown', onMouseDown);
      };
    }, [deepLinkEdit]);

    const resolveEditPageCount = () => resolveTotalPages();

    const handleSaveDeepLinkEdit = (e: React.FormEvent) => {
      e.preventDefault();
      if (!editor || !deepLinkEdit) return;
      const total = resolveEditPageCount();
      const targetIdx = findPageIndexByLabel(
        deepLinkEdit.pageInput,
        pageLabelsRef.current,
        total
      );
      if (targetIdx === null) {
        setDeepLinkEdit((prev) =>
          prev ? { ...prev, error: 'Bitte gültige Seitenzahl eingeben (z. B. 14 oder iv).' } : null
        );
        return;
      }
      const node = editor.state.doc.nodeAt(deepLinkEdit.pos);
      if (!node || node.type.name !== 'deepLink') {
        setDeepLinkEdit(null);
        return;
      }
      const nextLabel =
        deepLinkEdit.labelInput.trim() || formatPageRef(targetIdx, pageLabelsRef.current);
      const pageChanged = targetIdx !== deepLinkEdit.originalPageIndex;
      const nextAttrs = {
        ...node.attrs,
        pageIndex: targetIdx,
        label: nextLabel,
        highlightId: pageChanged ? null : node.attrs.highlightId,
        snapshotId: pageChanged ? null : node.attrs.snapshotId,
      };
      const tr = editor.state.tr.setNodeMarkup(deepLinkEdit.pos, undefined, nextAttrs);
      editor.view.dispatch(tr);
      applyContentValue(editor.isEmpty ? '' : editor.getHTML());
      setDeepLinkEdit(null);
      onNotifyRef.current?.(`Seitenverweis aktualisiert: [${nextLabel}]`);
    };

    const handleDeleteDeepLinkEdit = () => {
      if (!editor || !deepLinkEdit) return;
      const node = editor.state.doc.nodeAt(deepLinkEdit.pos);
      if (node && node.type.name === 'deepLink') {
        const tr = editor.state.tr.delete(deepLinkEdit.pos, deepLinkEdit.pos + node.nodeSize);
        editor.view.dispatch(tr);
        applyContentValue(editor.isEmpty ? '' : editor.getHTML());
        onNotifyRef.current?.('Seitenverweis entfernt');
      }
      setDeepLinkEdit(null);
    };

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
        const refLabel = formatPageRef(highlight.pageIndex, pageLabelsRef.current);
        const metaParagraphContent: unknown[] = [
          { type: 'text', text: `${citationText} · ${roleLabel} ` },
          {
            type: 'deepLink',
            attrs: {
              pageIndex: highlight.pageIndex,
              highlightId: highlight.id,
              label: refLabel,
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
        const refLabel = formatPageRef(snapshot.pageIndex, pageLabelsRef.current);
        editor
          .chain()
          .focus('end')
          .insertNotesSnapshot({
            snapshotId: snapshot.id,
            pageIndex: snapshot.pageIndex,
            src: snapshot.imageDataUrl,
            caption: snapshot.caption || `Abbildung / Bereich (${refLabel})`,
          })
          .run();
      },
      insertPageLink: (pageIndex) => {
        if (!editor) return;
        const refLabel = formatPageRef(pageIndex, pageLabelsRef.current);
        editor
          .chain()
          .focus()
          .insertDeepLink({ pageIndex, label: refLabel })
          .insertContent(' ')
          .run();
      },
      syncDeepLinkLabels: (nextLabels) => {
        if (!editor) return;
        const { state, view } = editor;
        let tr = state.tr;
        state.doc.descendants((node, pos) => {
          if (node.type.name === 'deepLink') {
            const pIdx = Number(node.attrs.pageIndex);
            if (!Number.isFinite(pIdx)) return;
            const nextLabel = formatPageRef(pIdx, nextLabels);
            if (node.attrs.label !== nextLabel) {
              tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, label: nextLabel });
            }
          }
        });
        if (tr.docChanged) {
          view.dispatch(tr);
          applyContentValue(editor.isEmpty ? '' : editor.getHTML());
        }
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
            onClick={() => {
              editor
                ?.chain()
                .focus()
                .insertDeepLink({
                  pageIndex: currentPageIndex,
                  label: currentPageRefLabel,
                })
                .insertContent(' ')
                .run();
              onNotify?.(`Seitenverweis [${currentPageRefLabel}] eingefügt`);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-mono font-semibold text-blue-800 hover:bg-blue-100"
            title="Strg + Alt + P"
          >
            <Link2 className="h-3 w-3" />
            <span>[{currentPageRefLabel}]</span>
          </button>

          {onToggleArrows && (
            <button
              type="button"
              onClick={onToggleArrows}
              className={`ml-0.5 inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                arrowsEnabled
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
              title="Visuelle Verbindungspfeile zur aktuellen PDF-Seite ein- oder ausblenden"
            >
              <ArrowRight className="h-3 w-3" />
              <span>Pfeile</span>
            </button>
          )}

          {arrowsEnabled && onStartArrowDrag && (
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
          <span className="truncate">
            Tippe <span className="font-mono">S.14</span> für Auto-Verweis · Rechtsklick bearbeitet · Strg + Alt + P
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
          onScroll={() => {
            updateLineGutterPosition();
            onEditorScroll?.();
          }}
          className="relative flex-1 min-h-0 overflow-y-auto bg-white"
        >
          {/* Vertikale Seitenzuweisungs-Linien neben den Zeilen */}
          {pageSections.map((sec) => {
            const isActive = sec.pageIndex === currentPageIndex;
            return (
              <button
                key={sec.key}
                type="button"
                onClick={() => onJumpRef.current({ pageIndex: sec.pageIndex })}
                style={{
                  top: sec.top,
                  height: sec.height,
                  backgroundColor: sec.color,
                  width: isActive ? 3.5 : 2,
                  opacity: isActive ? 0.95 : 0.45,
                }}
                className="absolute left-1.5 z-10 rounded-full transition-all hover:opacity-100 hover:w-[4px] cursor-pointer border-0 p-0"
                title={`Zugewiesen zu ${sec.label} (klicken zum Springen)`}
                aria-label={`Notizabschnitt für ${sec.label} öffnen`}
              />
            );
          })}

          {/* Kleiner Seitenverweis-Button direkt am Anfang der aktiven Zeile (fügt ohne Rückfrage ein) */}
          {lineButtonTop !== null && (
            <div
              className="absolute left-[13px] z-20 flex items-start"
              style={{ top: lineButtonTop }}
            >
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onAnimationEnd={() => setIsGutterFlashing(false)}
                onClick={() => {
                  editor
                    ?.chain()
                    .focus()
                    .insertDeepLink({
                      pageIndex: currentPageIndex,
                      label: currentPageRefLabel,
                    })
                    .insertContent(' ')
                    .run();
                  onNotify?.(`Seitenverweis [${currentPageRefLabel}] eingefügt`);
                }}
                className={`flex h-5 w-5 items-center justify-center rounded border text-blue-700 transition-colors cursor-pointer border-slate-200 bg-slate-50/90 opacity-65 hover:opacity-100 hover:border-blue-300 hover:bg-blue-50 ${
                  isGutterFlashing ? 'notes-gutter-btn-flash border-blue-500 bg-blue-100 opacity-100' : ''
                }`}
                title="Strg + Alt + P"
                aria-label="Seitenverweis einfügen (Strg + Alt + P)"
              >
                <Link2 className="h-3 w-3" />
              </button>
            </div>
          )}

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

          {/* Rechtsklick-Popover zum Bearbeiten oder Entfernen eines Seitenverweises */}
          {deepLinkEdit && (
            <form
              ref={linkEditPopoverRef}
              onSubmit={handleSaveDeepLinkEdit}
              style={{ top: deepLinkEdit.top, left: deepLinkEdit.left }}
              className="absolute z-50 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-2xl space-y-2.5 text-xs"
              role="dialog"
              aria-label="Seitenverweis bearbeiten"
              onContextMenu={(e) => e.preventDefault()}
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                <span className="font-semibold text-slate-900">Seitenverweis bearbeiten</span>
                <button
                  type="button"
                  onClick={() => setDeepLinkEdit(null)}
                  className="rounded px-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Schließen"
                >
                  ✕
                </button>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600">
                  Ziel-Buchseite (z. B. 14 oder iv)
                </span>
                <input
                  type="text"
                  autoFocus
                  value={deepLinkEdit.pageInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    const resolved = findPageIndexByLabel(
                      val,
                      pageLabelsRef.current,
                      resolveEditPageCount()
                    );
                    setDeepLinkEdit((prev) =>
                      prev
                        ? {
                            ...prev,
                            pageInput: val,
                            error: null,
                            labelInput:
                              !prev.customLabelTouched && resolved !== null
                                ? formatPageRef(resolved, pageLabelsRef.current)
                                : prev.labelInput,
                          }
                        : null
                    );
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600">Anzeigetext</span>
                <input
                  type="text"
                  value={deepLinkEdit.labelInput}
                  onChange={(e) =>
                    setDeepLinkEdit((prev) =>
                      prev
                        ? { ...prev, labelInput: e.target.value, customLabelTouched: true }
                        : null
                    )
                  }
                  placeholder="z. B. S. 14"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </label>

              {deepLinkEdit.error && (
                <p className="text-[11px] font-medium text-rose-700">{deepLinkEdit.error}</p>
              )}

              <div className="flex items-center justify-between gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={handleDeleteDeepLinkEdit}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                  title="Seitenverweis entfernen"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Entfernen</span>
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setDeepLinkEdit(null)}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Abbrechen
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-800"
                  >
                    Übernehmen
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }
);

NotesRichEditorPane.displayName = 'NotesRichEditorPane';
