import { Node, mergeAttributes } from '@tiptap/core';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    formulaBlock: {
      insertFormulaBlock: (content?: string) => ReturnType;
    };
  }
}

/**
 * Lokaler, offline-fähiger Formel-Block (LaTeX/Mathe-Syntax) ohne externe CDN-Fonts.
 */
export const FormulaBlockExtension = Node.create({
  name: 'formulaBlock',
  group: 'block',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,

  parseHTML() {
    return [{ tag: 'pre[data-formula-block]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'pre',
      mergeAttributes(HTMLAttributes, {
        'data-formula-block': 'true',
        class: 'notes-formula-block',
      }),
      ['code', {}, 0],
    ];
  },

  addCommands() {
    return {
      insertFormulaBlock:
        (content = '') =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            content: content ? [{ type: 'text', text: content }] : undefined,
          }),
    };
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Enter': () => {
        if (!this.editor.isActive(this.name)) return false;
        return this.editor.commands.exitCode();
      },
    };
  },
});
