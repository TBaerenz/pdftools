import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const collapsiblePluginKey = new PluginKey<Set<number>>('collapsibleHeading');

/**
 * Einklappbare Überschriften (H1–H3) für die Outliner-Ansicht via ProseMirror-Decorations.
 * Das gespeicherte HTML bleibt dabei zu 100 % sauberes Standard-HTML (ideal für Markdown-Export).
 */
export const CollapsibleHeadingExtension = Extension.create({
  name: 'collapsibleHeading',

  addProseMirrorPlugins() {
    return [
      new Plugin<Set<number>>({
        key: collapsiblePluginKey,
        state: {
          init: () => new Set<number>(),
          apply: (tr, collapsedSet) => {
            const meta = tr.getMeta(collapsiblePluginKey) as { togglePos?: number } | undefined;
            let next = collapsedSet;

            if (tr.docChanged && collapsedSet.size > 0) {
              const mapped = new Set<number>();
              collapsedSet.forEach((pos) => {
                const newPos = tr.mapping.map(pos, -1);
                if (newPos >= 0 && newPos < tr.doc.content.size) {
                  const node = tr.doc.nodeAt(newPos);
                  if (node && node.type.name === 'heading') {
                    mapped.add(newPos);
                  }
                }
              });
              next = mapped;
            }

            if (meta && typeof meta.togglePos === 'number') {
              next = new Set(next);
              if (next.has(meta.togglePos)) next.delete(meta.togglePos);
              else next.add(meta.togglePos);
            }

            return next;
          },
        },
        props: {
          decorations(state) {
            const collapsed = collapsiblePluginKey.getState(state);
            if (!collapsed) return DecorationSet.empty;

            const decorations: Decoration[] = [];
            let hideUntilLevel: number | null = null;

            state.doc.forEach((node, pos) => {
              const isHeading = node.type.name === 'heading';
              const level = isHeading ? Number(node.attrs.level) || 1 : 99;

              if (hideUntilLevel !== null) {
                if (isHeading && level <= hideUntilLevel) {
                  hideUntilLevel = null;
                } else {
                  decorations.push(
                    Decoration.node(pos, pos + node.nodeSize, {
                      class: 'notes-folded-block',
                    })
                  );
                  return;
                }
              }

              if (isHeading) {
                const isCollapsed = collapsed.has(pos);
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.contentEditable = 'false';
                btn.className = `notes-heading-toggle ${isCollapsed ? 'is-collapsed' : ''}`;
                btn.setAttribute(
                  'aria-label',
                  isCollapsed ? 'Abschnitt aufklappen' : 'Abschnitt einklappen'
                );
                btn.title = isCollapsed ? 'Abschnitt aufklappen' : 'Abschnitt einklappen';
                btn.textContent = isCollapsed ? '▸' : '▾';
                btn.addEventListener('mousedown', (ev) => {
                  ev.preventDefault();
                  ev.stopPropagation();
                });
                btn.addEventListener('click', (ev) => {
                  ev.preventDefault();
                  ev.stopPropagation();
                  const view = (btn as unknown as { __pmView?: import('@tiptap/pm/view').EditorView }).__pmView;
                  if (view) {
                    view.dispatch(
                      view.state.tr.setMeta(collapsiblePluginKey, { togglePos: pos })
                    );
                  }
                });

                decorations.push(
                  Decoration.widget(pos + 1, (view) => {
                    (btn as unknown as { __pmView?: import('@tiptap/pm/view').EditorView }).__pmView = view;
                    return btn;
                  }, {
                    side: -1,
                    ignoreSelection: true,
                    key: `fold-${pos}-${isCollapsed ? 1 : 0}`,
                  })
                );

                if (isCollapsed) {
                  decorations.push(
                    Decoration.node(pos, pos + node.nodeSize, {
                      class: 'notes-heading-collapsed',
                    })
                  );
                  hideUntilLevel = level;
                }
              }
            });

            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});
