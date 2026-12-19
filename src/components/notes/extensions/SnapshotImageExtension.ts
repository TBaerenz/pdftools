import { Node, mergeAttributes } from '@tiptap/core';

export interface SnapshotImageAttrs {
  snapshotId: string;
  pageIndex: number;
  src: string;
  caption?: string;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    notesSnapshot: {
      insertNotesSnapshot: (attrs: SnapshotImageAttrs) => ReturnType;
    };
  }
}

export const SnapshotImageExtension = Node.create({
  name: 'notesSnapshot',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      snapshotId: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-snapshot-id') || '',
        renderHTML: (attrs) => ({ 'data-snapshot-id': String(attrs.snapshotId || '') }),
      },
      pageIndex: {
        default: 0,
        parseHTML: (el) => {
          const v = Number(el.getAttribute('data-page-index'));
          return Number.isFinite(v) ? v : 0;
        },
        renderHTML: (attrs) => ({ 'data-page-index': String(attrs.pageIndex ?? 0) }),
      },
      src: {
        default: '',
        parseHTML: (el) => el.querySelector('img')?.getAttribute('src') || el.getAttribute('data-src') || '',
        renderHTML: () => ({}),
      },
      caption: {
        default: '',
        parseHTML: (el) => el.querySelector('figcaption')?.textContent?.trim() || el.getAttribute('data-caption') || '',
        renderHTML: (attrs) => ({ 'data-caption': String(attrs.caption || '') }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'figure[data-notes-snapshot]' }];
  },

  renderHTML({ HTMLAttributes, node }) {
    const pageNum = (Number(node.attrs.pageIndex) || 0) + 1;
    const caption = node.attrs.caption || `Abbildung / Bereich (S. ${pageNum})`;
    return [
      'figure',
      mergeAttributes(HTMLAttributes, {
        'data-notes-snapshot': 'true',
        class: 'notes-snapshot-figure',
        contenteditable: 'false',
      }),
      [
        'div',
        { class: 'notes-snapshot-header' },
        [
          'span',
          {
            'data-deep-link': 'true',
            'data-page-index': String(node.attrs.pageIndex ?? 0),
            'data-snapshot-id': String(node.attrs.snapshotId || ''),
            class: 'notes-deep-link-pill',
            title: `Zu Seite ${pageNum} im PDF springen`,
          },
          `[S. ${pageNum}]`,
        ],
        ['span', { class: 'notes-snapshot-label' }, 'Snapshot'],
      ],
      [
        'img',
        {
          src: String(node.attrs.src || ''),
          alt: caption,
          class: 'notes-snapshot-img',
        },
      ],
      ['figcaption', { class: 'notes-snapshot-caption' }, caption],
    ];
  },

  addCommands() {
    return {
      insertNotesSnapshot:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent([
            {
              type: this.name,
              attrs,
            },
            { type: 'paragraph' },
          ]),
    };
  },
});
