import React, { useCallback, useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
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
  Highlighter,
  Italic,
  List,
  ListOrdered,
  MoveVertical,
  Underline as UnderlineIcon,
} from 'lucide-react';
import { AnchorMark } from './AnchorMarkExtension';
import { PlaceholderExtension } from './PlaceholderExtension';

interface StartArrowDragInfo {
  anchorId: string;
  anchorText: string;
  startClientX: number;
  startClientY: number;
  applyAnchorMark: () => void;
}

interface CompanionPageCardProps {
  pageIndex: number;
  html: string;
  projectLoadVersion: number;
  scrollWrapperRef: React.RefObject<HTMLDivElement | null>;
  onHtmlChange: (pageIndex: number, html: string) => void;
  onFocusEditor: (ed: Editor) => void;
  onUserActivity: () => void;
  onStartArrowDrag: (info: StartArrowDragInfo) => void;
  onSelectionHandleChange: (
    handle: {
      top: number;
      left: number;
      triggerDrag: (e: React.PointerEvent) => void;
    } | null
  ) => void;
  registerEditor: (pageIndex: number, ed: Editor | null) => void;
}

const CompanionPageCard: React.FC<CompanionPageCardProps> = ({
  pageIndex,
  html,
  projectLoadVersion,
  scrollWrapperRef,
  onHtmlChange,
  onFocusEditor,
  onUserActivity,
  onStartArrowDrag,
  onSelectionHandleChange,
  registerEditor,
}) => {
  const placeholderText =
    pageIndex === 0
      ? 'Notizen zu Seite 1 – formatierten Text per Strg+V einfügen oder Wort für Pfeil markieren...'
      : `Notizen zu Seite ${pageIndex + 1}...`;

  const editorRef = useRef<Editor | null>(null);
  const selectionTimerRef = useRef<number | null>(null);
  const lastTypedAtRef = useRef<number>(0);

  const clearSelectionTimer = useCallback(() => {
    if (selectionTimerRef.current !== null) {
      window.clearTimeout(selectionTimerRef.current);
      selectionTimerRef.current = null;
    }
  }, []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2] },
      }),
      Underline,
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      AnchorMark,
      PlaceholderExtension.configure({
        placeholder: placeholderText,
      }),
    ],
    content: html || '',
    editorProps: {
      attributes: {
        class: 'tiptap-editor min-h-[160px] px-4 py-3 text-sm text-slate-800',
      },
      handleDOMEvents: {
        keydown: (_view, event) => {
          onUserActivity();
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
            event.preventDefault();
            return true;
          }
          if (
            !event.ctrlKey &&
            !event.metaKey &&
            !event.altKey &&
            (event.key.length === 1 ||
              event.key === 'Backspace' ||
              event.key === 'Delete' ||
              event.key === 'Enter')
          ) {
            lastTypedAtRef.current = Date.now();
            clearSelectionTimer();
            onSelectionHandleChange(null);
          }
          return false;
        },
        input: () => {
          onUserActivity();
          lastTypedAtRef.current = Date.now();
          clearSelectionTimer();
          onSelectionHandleChange(null);
          return false;
        },
        mousedown: (view, event) => {
          if (!event.altKey) return false;
          const posInfo = view.posAtCoords({ left: event.clientX, top: event.clientY });
          if (!posInfo) return false;

          const doc = view.state.doc;
          const $pos = doc.resolve(posInfo.pos);
          const parentText = $pos.parent.textContent;
          const offsetInParent = $pos.parentOffset;

          let startOff = offsetInParent;
          let endOff = offsetInParent;
          while (startOff > 0 && /\S/.test(parentText[startOff - 1])) startOff--;
          while (endOff < parentText.length && /\S/.test(parentText[endOff])) endOff++;

          const blockStart = $pos.start();
          const from = blockStart + startOff;
          const to = blockStart + endOff;
          const word = doc.textBetween(from, to, ' ').trim();
          if (!word) return false;

          event.preventDefault();
          const anchorId = `anc_${crypto.randomUUID().slice(0, 8)}`;
          onStartArrowDrag({
            anchorId,
            anchorText: word,
            startClientX: event.clientX,
            startClientY: event.clientY,
            applyAnchorMark: () => {
              const markType = view.state.schema.marks.anchorMark;
              if (!markType) return;
              const tr = view.state.tr
                .setSelection(TextSelection.create(view.state.doc, from, to))
                .addMark(from, to, markType.create({ anchorId }));
              view.dispatch(tr);
              onHtmlChange(
                pageIndex,
                editorRef.current ? editorRef.current.getHTML() : view.dom.innerHTML
              );
            },
          });
          return true;
        },
      },
    },
    onFocus: ({ editor: ed }) => {
      onFocusEditor(ed);
    },
    onUpdate: ({ editor: ed }) => {
      lastTypedAtRef.current = Date.now();
      clearSelectionTimer();
      onSelectionHandleChange(null);
      onHtmlChange(pageIndex, ed.isEmpty ? '' : ed.getHTML());
    },
    onSelectionUpdate: ({ editor: ed }) => {
      onFocusEditor(ed);
      clearSelectionTimer();
      onSelectionHandleChange(null);

      const wrapper = scrollWrapperRef.current;
      if (!wrapper) return;

      const { from, to } = ed.state.selection;
      let selFrom = from;
      let selTo = to;
      if (from === to) {
        const $pos = ed.state.doc.resolve(from);
        const txt = $pos.parent.textContent;
        const off = $pos.parentOffset;
        let s = off;
        let e = off;
        while (s > 0 && /\S/.test(txt[s - 1])) s--;
        while (e < txt.length && /\S/.test(txt[e])) e++;
        const blockStart = $pos.start();
        selFrom = blockStart + s;
        selTo = blockStart + e;
      }

      const selectedText = ed.state.doc.textBetween(selFrom, selTo, ' ').trim();
      if (!selectedText) {
        return;
      }

      const recentlyTyped = Date.now() - lastTypedAtRef.current < 1000;
      const delayMs = recentlyTyped || from === to ? 700 : 250;

      selectionTimerRef.current = window.setTimeout(() => {
        if (ed.isDestroyed || !ed.isFocused) return;
        const curWrapper = scrollWrapperRef.current;
        if (!curWrapper) return;
        try {
          const coords = ed.view.coordsAtPos(selTo);
          const wrapperRect = curWrapper.getBoundingClientRect();
          const top = Math.max(4, coords.top - wrapperRect.top + curWrapper.scrollTop - 30);
          const left = Math.min(
            wrapperRect.width - 135,
            Math.max(8, coords.left - wrapperRect.left)
          );

          onSelectionHandleChange({
            top,
            left,
            triggerDrag: (e: React.PointerEvent) => {
              e.preventDefault();
              e.stopPropagation();
              const anchorId = `anc_${crypto.randomUUID().slice(0, 8)}`;
              onStartArrowDrag({
                anchorId,
                anchorText: selectedText,
                startClientX: e.clientX,
                startClientY: e.clientY,
                applyAnchorMark: () => {
                  const markType = ed.state.schema.marks.anchorMark;
                  if (!markType) return;
                  const tr = ed.state.tr
                    .setSelection(TextSelection.create(ed.state.doc, selFrom, selTo))
                    .addMark(selFrom, selTo, markType.create({ anchorId }));
                  ed.view.dispatch(tr);
                  onHtmlChange(pageIndex, ed.getHTML());
                  onSelectionHandleChange(null);
                },
              });
            },
          });
        } catch {
          onSelectionHandleChange(null);
        }
      }, delayMs);
    },
  });

  useEffect(() => {
    editorRef.current = editor || null;
    registerEditor(pageIndex, editor || null);
    return () => {
      clearSelectionTimer();
      editorRef.current = null;
      registerEditor(pageIndex, null);
    };
  }, [editor, pageIndex, registerEditor, clearSelectionTimer]);

  // Bei Projekt-Laden (JSON / IndexedDB) HTML sauber neu einspielen
  const lastAppliedVersionRef = useRef<number>(projectLoadVersion);
  useEffect(() => {
    if (!editor) return;
    if (projectLoadVersion !== lastAppliedVersionRef.current) {
      lastAppliedVersionRef.current = projectLoadVersion;
      editor.commands.setContent(html || '', { emitUpdate: false });
    }
  }, [editor, html, pageIndex, projectLoadVersion]);

  return (
    <div
      data-companion-page={pageIndex}
      className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3.5 py-1.5 text-[11px] font-semibold text-slate-600">
        <span>Begleitdokument · Seite {pageIndex + 1}</span>
        <span className="font-normal text-slate-400">passend zu PDF-Seite {pageIndex + 1}</span>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
};

interface CompanionEditorPaneProps {
  pagesHtml: string[];
  projectLoadVersion: number;
  lineHeight?: number;
  onLineHeightChange?: (val: number) => void;
  onPageHtmlChange: (pageIndex: number, html: string) => void;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onUserActivity: () => void;
  onLeftScrollChanged: () => void;
  onStartArrowDrag: (info: StartArrowDragInfo) => void;
  onEditorReady: (api: {
    removeAnchorMarkById: (anchorId: string) => void;
    getAnchorElement: (anchorId: string) => HTMLElement | null;
    getPageElement: (pageIndex: number) => HTMLElement | null;
  }) => void;
}

export const CompanionEditorPane: React.FC<CompanionEditorPaneProps> = ({
  pagesHtml,
  projectLoadVersion,
  lineHeight = 1.45,
  onLineHeightChange,
  onPageHtmlChange,
  scrollContainerRef,
  onUserActivity,
  onLeftScrollChanged,
  onStartArrowDrag,
  onEditorReady,
}) => {
  const editorsMapRef = useRef<Map<number, Editor>>(new Map());
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);
  const [selectionHandle, setSelectionHandle] = useState<{
    top: number;
    left: number;
    triggerDrag: (e: React.PointerEvent) => void;
  } | null>(null);
  const paneWrapperRef = useRef<HTMLDivElement | null>(null);

  const registerEditor = useCallback((pageIndex: number, ed: Editor | null) => {
    if (ed) {
      editorsMapRef.current.set(pageIndex, ed);
      setActiveEditor((prev) => prev || ed);
    } else {
      editorsMapRef.current.delete(pageIndex);
    }
  }, []);

  useEffect(() => {
    onEditorReady({
      removeAnchorMarkById: (anchorId: string) => {
        editorsMapRef.current.forEach((ed, pageIndex) => {
          const { state, view } = ed;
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
            onPageHtmlChange(pageIndex, ed.isEmpty ? '' : ed.getHTML());
          }
        });
      },
      getAnchorElement: (anchorId: string) => {
        for (const ed of editorsMapRef.current.values()) {
          const el = ed.view.dom.querySelector(`[data-anchor-id="${anchorId}"]`) as HTMLElement | null;
          if (el) return el;
        }
        return null;
      },
      getPageElement: (pageIndex: number) => {
        return paneWrapperRef.current?.querySelector(
          `[data-companion-page="${pageIndex}"]`
        ) as HTMLElement | null;
      },
    });
  }, [onEditorReady, onPageHtmlChange, pagesHtml.length, projectLoadVersion]);

  return (
    <div className="flex h-full flex-col bg-slate-100/70">
      {/* Schlanke Formatierungsleiste für die jeweils aktive Seite */}
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-white px-3 py-1.5">
        <button
          type="button"
          onClick={() => activeEditor?.chain().focus().toggleBold().run()}
          className={`rounded p-1.5 text-slate-700 hover:bg-slate-100 ${
            activeEditor?.isActive('bold') ? 'bg-slate-100 text-blue-700' : ''
          }`}
          title="Fett"
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => activeEditor?.chain().focus().toggleItalic().run()}
          className={`rounded p-1.5 text-slate-700 hover:bg-slate-100 ${
            activeEditor?.isActive('italic') ? 'bg-slate-100 text-blue-700' : ''
          }`}
          title="Kursiv"
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => activeEditor?.chain().focus().toggleUnderline().run()}
          className={`rounded p-1.5 text-slate-700 hover:bg-slate-100 ${
            activeEditor?.isActive('underline') ? 'bg-slate-100 text-blue-700' : ''
          }`}
          title="Unterstrichen"
        >
          <UnderlineIcon className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-slate-300" aria-hidden="true" />

        <button
          type="button"
          onClick={() => activeEditor?.chain().focus().toggleHeading({ level: 1 }).run()}
          className={`rounded p-1.5 text-slate-700 hover:bg-slate-100 ${
            activeEditor?.isActive('heading', { level: 1 }) ? 'bg-slate-100 text-blue-700' : ''
          }`}
          title="Überschrift 1"
        >
          <Heading1 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => activeEditor?.chain().focus().toggleHeading({ level: 2 }).run()}
          className={`rounded p-1.5 text-slate-700 hover:bg-slate-100 ${
            activeEditor?.isActive('heading', { level: 2 }) ? 'bg-slate-100 text-blue-700' : ''
          }`}
          title="Überschrift 2"
        >
          <Heading2 className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-slate-300" aria-hidden="true" />

        <button
          type="button"
          onClick={() => activeEditor?.chain().focus().toggleBulletList().run()}
          className={`rounded p-1.5 text-slate-700 hover:bg-slate-100 ${
            activeEditor?.isActive('bulletList') ? 'bg-slate-100 text-blue-700' : ''
          }`}
          title="Aufzählung"
        >
          <List className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => activeEditor?.chain().focus().toggleOrderedList().run()}
          className={`rounded p-1.5 text-slate-700 hover:bg-slate-100 ${
            activeEditor?.isActive('orderedList') ? 'bg-slate-100 text-blue-700' : ''
          }`}
          title="Nummerierte Liste"
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-slate-300" aria-hidden="true" />

        <label
          className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs text-slate-600 hover:bg-slate-100 cursor-pointer"
          title="Textfarbe"
        >
          <span>A</span>
          <input
            type="color"
            onChange={(e) => activeEditor?.chain().focus().setColor(e.target.value).run()}
            className="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
          />
        </label>

        <button
          type="button"
          onClick={() => activeEditor?.chain().focus().toggleHighlight({ color: '#fef08a' }).run()}
          className={`rounded p-1.5 text-slate-700 hover:bg-slate-100 ${
            activeEditor?.isActive('highlight') ? 'bg-amber-100 text-amber-900' : ''
          }`}
          title="Gelb hervorheben"
        >
          <Highlighter className="h-3.5 w-3.5" />
        </button>

        {onLineHeightChange && (
          <>
            <span className="mx-1 h-4 w-px bg-slate-300" aria-hidden="true" />
            <label
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-slate-600 hover:bg-slate-100"
              title="Zeilenabstand im Begleitdokument"
            >
              <MoveVertical className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <select
                value={lineHeight}
                onChange={(e) => onLineHeightChange(Number(e.target.value))}
                aria-label="Zeilenabstand im Begleitdokument"
                className="bg-transparent font-mono text-[11px] font-medium text-slate-700 outline-none cursor-pointer"
              >
                <option value={1.15}>1.15×</option>
                <option value={1.3}>1.3×</option>
                <option value={1.45}>1.45×</option>
                <option value={1.65}>1.65×</option>
                <option value={2.0}>2.0×</option>
                <option value={2.5}>2.5×</option>
              </select>
            </label>
          </>
        )}

        <span className="ml-auto hidden sm:inline text-[11px] text-slate-500">
          Wort anklicken → „Pfeil ziehen“ oder Alt+Ziehen
        </span>
      </div>

      {/* Scrollbarer Seiten-Stapel passend zu den PDF-Seiten */}
      <div
        ref={(el) => {
          paneWrapperRef.current = el;
          if (scrollContainerRef && 'current' in scrollContainerRef) {
            (scrollContainerRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
          }
        }}
        style={{ '--companion-lh': String(lineHeight) } as React.CSSProperties}
        onScroll={onLeftScrollChanged}
        onWheel={onUserActivity}
        onTouchMove={onUserActivity}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) onUserActivity();
        }}
        className="relative flex-1 overflow-y-auto p-3 space-y-3"
      >
        {selectionHandle && (
          <button
            type="button"
            onPointerDown={selectionHandle.triggerDrag}
            style={{ top: selectionHandle.top, left: selectionHandle.left }}
            className="absolute z-20 inline-flex items-center gap-1 rounded-md bg-blue-700 px-2 py-1 text-[11px] font-semibold text-white shadow-md hover:bg-blue-800 cursor-grab active:cursor-grabbing select-none"
            title="Gedrückt halten und auf eine PDF-Stelle ziehen"
          >
            <span>Pfeil ziehen</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        )}

        {pagesHtml.map((pageHtml, idx) => (
          <CompanionPageCard
            key={idx}
            pageIndex={idx}
            html={pageHtml}
            projectLoadVersion={projectLoadVersion}
            scrollWrapperRef={paneWrapperRef}
            onHtmlChange={onPageHtmlChange}
            onFocusEditor={setActiveEditor}
            onUserActivity={onUserActivity}
            onStartArrowDrag={onStartArrowDrag}
            onSelectionHandleChange={setSelectionHandle}
            registerEditor={registerEditor}
          />
        ))}
      </div>
    </div>
  );
};
