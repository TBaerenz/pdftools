import { Node, mergeAttributes } from '@tiptap/core';

export interface DeepLinkAttrs {
  pageIndex: number;
  highlightId?: string | null;
  snapshotId?: string | null;
  label?: string | null;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    deepLink: {
      insertDeepLink: (attrs: DeepLinkAttrs) => ReturnType;
    };
  }
}

export const DeepLinkExtension = Node.create({
  name: 'deepLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      pageIndex: {
        default: 0,
        parseHTML: (el) => {
          const val = Number(el.getAttribute('data-page-index'));
          return Number.isFinite(val) ? val : 0;
        },
        renderHTML: (attrs) => ({ 'data-page-index': String(attrs.pageIndex ?? 0) }),
      },
      highlightId: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-highlight-id') || null,
        renderHTML: (attrs) =>
          attrs.highlightId ? { 'data-highlight-id': String(attrs.highlightId) } : {},
      },
      snapshotId: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-snapshot-id') || null,
        renderHTML: (attrs) =>
          attrs.snapshotId ? { 'data-snapshot-id': String(attrs.snapshotId) } : {},
      },
      label: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-label') || null,
        renderHTML: (attrs) => (attrs.label ? { 'data-label': String(attrs.label) } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-deep-link]' }];
  },

  renderHTML({ HTMLAttributes, node }) {
    const pageNum = (Number(node.attrs.pageIndex) || 0) + 1;
    const text = node.attrs.label || `S. ${pageNum}`;
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-deep-link': 'true',
        class: 'notes-deep-link-pill',
        contenteditable: 'false',
        title: `Zu Seite ${pageNum} im PDF springen`,
      }),
      `[${text}]`,
    ];
  },

  addCommands() {
    return {
      insertDeepLink:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs,
          }),
    };
  },
});
