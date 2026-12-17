import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export interface PlaceholderOptions {
  placeholder: string;
}

/**
 * Zeigt grauen Beispieltext als echten CSS-Placeholder, solange der Editor leer ist.
 * Verschwindet automatisch beim ersten Tastendruck oder Einfügen.
 */
export const PlaceholderExtension = Extension.create<PlaceholderOptions>({
  name: 'placeholder',

  addOptions() {
    return {
      placeholder: '',
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('lokalpdf-placeholder'),
        props: {
          decorations: ({ doc }) => {
            const isDocEmpty =
              doc.childCount === 1 &&
              doc.firstChild?.isTextblock &&
              doc.firstChild.content.size === 0;

            if (!isDocEmpty || !this.options.placeholder) {
              return DecorationSet.empty;
            }

            const firstChild = doc.firstChild;
            if (!firstChild) return DecorationSet.empty;

            const deco = Decoration.node(0, firstChild.nodeSize, {
              class: 'is-editor-empty',
              'data-placeholder': this.options.placeholder,
            });
            return DecorationSet.create(doc, [deco]);
          },
        },
      }),
    ];
  },
});
