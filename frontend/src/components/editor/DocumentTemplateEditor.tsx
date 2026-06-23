import React, { useEffect, useImperativeHandle, useMemo } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { DocumentTemplateToolbar } from "./DocumentTemplateToolbar";
import { createDocumentTiptapExtensions } from "./tiptapExtensions";

export type DocumentTemplateEditorHandle = {
  getHTML: () => string;
};

export type DocumentTemplateEditorProps = {
  value?: string;
  onChange?: (html: string) => void;
  placeholder?: string;
  disabled?: boolean;
  showToolbar?: boolean;
  previewMinHeight?: number;
  previewMaxHeight?: number;
  /** Bỏ lớp nền xám bên ngoài khi đã bọc bởi `.word-like-editor-shell` */
  embedded?: boolean;
};

const PAGE_MARGIN_STYLE = {
  "--page-margin-left": "30mm",
  "--page-margin-right": "20mm",
  "--page-margin-top": "20mm",
  "--page-margin-bottom": "20mm",
} as React.CSSProperties;

const DocumentTemplateEditor = React.forwardRef<
  DocumentTemplateEditorHandle,
  DocumentTemplateEditorProps
>(function DocumentTemplateEditor(
  {
    value = "",
    onChange,
    placeholder = "Nhập nội dung...",
    disabled = false,
    showToolbar = true,
    previewMinHeight = 640,
    previewMaxHeight = 780,
    embedded = false,
  },
  ref,
) {
  const extensions = useMemo(
    () => createDocumentTiptapExtensions(placeholder),
    [placeholder],
  );

  const editor = useEditor({
    extensions,
    content: value || "<p></p>",
    editable: !disabled,
    onUpdate: ({ editor: ed }) => {
      onChange?.(ed.getHTML());
    },
    editorProps: {
      attributes: {
        class: "template-admin-tiptap",
        spellcheck: "false",
      },
    },
  });

  useImperativeHandle(
    ref,
    () => ({
      getHTML: () => editor?.getHTML() ?? value ?? "",
    }),
    [editor, value],
  );

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled);
  }, [disabled, editor]);

  useEffect(() => {
    if (!editor) return;
    const next = value || "<p></p>";
    if (editor.getHTML() !== next) {
      editor.commands.setContent(next, { emitUpdate: false });
    }
  }, [editor, value]);

  return (
    <div
      className={`document-template-editor${embedded ? " document-template-editor--embedded" : ""}`}
    >
      {showToolbar ? (
        <DocumentTemplateToolbar editor={editor} disabled={disabled} />
      ) : null}
      <div
        className="template-admin-preview-shell template-html-preview"
        style={{
          background: embedded ? "transparent" : "#f3f4f6",
          padding: embedded ? 0 : 16,
          minHeight: previewMinHeight,
          maxHeight: previewMaxHeight,
          overflow: "auto",
          borderRadius: embedded ? 0 : 10,
        }}
      >
        <div
          className={`template-admin-sheet${embedded ? " template-admin-sheet--wide" : ""}`}
          style={PAGE_MARGIN_STYLE}
        >
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
});

export default DocumentTemplateEditor;
