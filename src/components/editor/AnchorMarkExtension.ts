import { Mark, mergeAttributes } from '@tiptap/core';

export interface AnchorMarkAttributes {
  anchorId: string;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    anchorMark: {
      setAnchorMark: (attrs: AnchorMarkAttributes) => ReturnType;
      unsetAnchorMark: () => ReturnType;
    };
  }
}

/**
 * Benutzerdefinierte ProseMirror/TipTap Inline-Mark für Pfeil-Verankerungen.
 * Verwendet `<span data-anchor-id="...">`, um Konflikte mit TipTap Highlight (`<mark>`) zu vermeiden.
 */
export const AnchorMark = Mark.create({
  name: 'anchorMark',
  priority: 1000,
  inclusive: false,

  addAttributes() {
    return {
      anchorId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-anchor-id'),
        renderHTML: (attributes) => {
          if (!attributes.anchorId) return {};
          return { 'data-anchor-id': attributes.anchorId };
        },
      },
    };
  },

  parseHTML() {
    return [
      { tag: 'span[data-anchor-id]' },
      { tag: 'mark[data-anchor-id]' },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setAnchorMark:
        (attrs) =>
        ({ commands }) => {
          return commands.setMark(this.name, attrs);
        },
      unsetAnchorMark:
        () =>
        ({ commands }) => {
          return commands.unsetMark(this.name);
        },
    };
  },
});
