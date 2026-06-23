import { Editor } from '@tiptap/core';
import { createDocumentTiptapExtensions } from '@/components/editor/tiptapExtensions';

function cssValue(value: string | number): string {
  return typeof value === 'number' ? String(value) : value;
}

function cssStylesToHtml(cssStyles?: Record<string, Record<string, string | number>>): string {
  if (!cssStyles || Object.keys(cssStyles).length === 0) return '';
  const rules = Object.entries(cssStyles)
    .map(([selector, styles]) => {
      const body = Object.entries(styles)
        .map(([prop, value]) => `${prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}:${cssValue(value)}`)
        .join(';');
      return body ? `.template-admin-tiptap ${selector}{${body}}` : '';
    })
    .filter(Boolean)
    .join('\n');
  return rules ? `<style data-tiptap-docx-styles="1">${rules}</style>` : '';
}

export function tiptapJsonToHtml(
  content: unknown,
  cssStyles?: Record<string, Record<string, string | number>>,
): string {
  if (!content) return '';

  const editor = new Editor({
    extensions: createDocumentTiptapExtensions(''),
    content: content as any,
    editable: false,
  });

  try {
    return `${cssStylesToHtml(cssStyles)}${editor.getHTML()}`;
  } finally {
    editor.destroy();
  }
}
