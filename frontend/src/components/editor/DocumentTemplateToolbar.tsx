import React, { useEffect, useState } from "react";
import { Button, InputNumber, Modal, Popover, Select, Space } from "antd";
import {
  PlusOutlined,
  MinusOutlined,
  BoldOutlined,
  ItalicOutlined,
  UnderlineOutlined,
  StrikethroughOutlined,
  OrderedListOutlined,
  UnorderedListOutlined,
  AlignLeftOutlined,
  AlignCenterOutlined,
  AlignRightOutlined,
  LinkOutlined,
  PictureOutlined,
  TableOutlined,
} from "@ant-design/icons";
import type { Editor } from "@tiptap/react";
import { FONT_FAMILY_OPTIONS, FONT_SIZE_OPTIONS } from "./tiptapExtensions";

type Props = {
  editor: Editor | null;
  disabled?: boolean;
};

export const DocumentTemplateToolbar: React.FC<Props> = ({
  editor,
  disabled,
}) => {
  const inactive = !editor || disabled;
  const [, setTick] = useState(0);
  const [tablePickerOpen, setTablePickerOpen] = useState(false);
  const [tableRowsHover, setTableRowsHover] = useState(0);
  const [tableColsHover, setTableColsHover] = useState(0);
  const [customTableOpen, setCustomTableOpen] = useState(false);
  const [customRows, setCustomRows] = useState(3);
  const [customCols, setCustomCols] = useState(3);

  useEffect(() => {
    if (!editor) return;
    const refresh = () => setTick((v) => v + 1);
    editor.on("selectionUpdate", refresh);
    editor.on("transaction", refresh);
    return () => {
      editor.off("selectionUpdate", refresh);
      editor.off("transaction", refresh);
    };
  }, [editor]);

  const headingValue = editor?.isActive("heading", { level: 1 })
    ? "h1"
    : editor?.isActive("heading", { level: 2 })
      ? "h2"
      : editor?.isActive("heading", { level: 3 })
        ? "h3"
        : "paragraph";

  const currentFontFamily =
    (editor?.getAttributes("textStyle").fontFamily as string | undefined) ||
    "Times New Roman";
  const currentFontSizeRaw = (editor?.getAttributes("textStyle").fontSize ??
    "16px") as string;
  const currentFontSize = Number.parseInt(currentFontSizeRaw, 10) || 16;

  const setFontSize = (size: number) => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .setMark("textStyle", { fontSize: `${size}px` })
      .run();
  };

  const insertTable = (rows: number, cols: number) => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .insertTable({ rows, cols, withHeaderRow: true })
      .run();
    setTablePickerOpen(false);
  };

  const tablePickerContent = (
    <div style={{ width: 240 }}>
      <div style={{ fontSize: 12, marginBottom: 8, color: "#475569" }}>
        {tableRowsHover > 0 && tableColsHover > 0
          ? `${tableRowsHover} x ${tableColsHover}`
          : "Chọn kích thước bảng"}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(8, 1fr)",
          gap: 4,
          marginBottom: 8,
        }}
      >
        {Array.from({ length: 64 }).map((_, idx) => {
          const row = Math.floor(idx / 8) + 1;
          const col = (idx % 8) + 1;
          const active = row <= tableRowsHover && col <= tableColsHover;
          return (
            <button
              key={`${row}-${col}`}
              type="button"
              onMouseEnter={() => {
                setTableRowsHover(row);
                setTableColsHover(col);
              }}
              onClick={() => insertTable(row, col)}
              style={{
                width: 24,
                height: 24,
                border: "1px solid #cbd5e1",
                borderRadius: 4,
                background: active ? "#93c5fd" : "#fff",
                cursor: "pointer",
              }}
            />
          );
        })}
      </div>
      <Button
        size="small"
        block
        onClick={() => {
          setTablePickerOpen(false);
          setCustomTableOpen(true);
        }}
      >
        Nhập số hàng / cột...
      </Button>
    </div>
  );

  return (
    <div className="document-template-toolbar">
      <Select
        size="small"
        disabled={inactive}
        value={currentFontFamily}
        onChange={(value) => editor?.chain().focus().setFontFamily(value).run()}
        style={{ width: 170 }}
        options={FONT_FAMILY_OPTIONS.map((f) => ({
          value: f.value,
          label: <span style={{ fontFamily: f.value }}>{f.label}</span>,
        }))}
      />
      <Select
        size="small"
        disabled={inactive}
        value={headingValue}
        style={{ width: 130 }}
        onChange={(value) => {
          if (!editor) return;
          if (value === "paragraph") {
            editor.chain().focus().setParagraph().run();
            return;
          }
          const level = Number(value.replace("h", "")) as 1 | 2 | 3;
          editor.chain().focus().toggleHeading({ level }).run();
        }}
        options={[
          { value: "paragraph", label: "Paragraph" },
          { value: "h1", label: "Heading 1" },
          { value: "h2", label: "Heading 2" },
          { value: "h3", label: "Heading 3" },
        ]}
      />
      <div className="document-template-toolbar__font-size">
        <Button
          size="small"
          disabled={inactive || currentFontSize <= 8}
          icon={<MinusOutlined />}
          onClick={() => setFontSize(Math.max(8, currentFontSize - 1))}
        />
        <Select
          size="small"
          disabled={inactive}
          value={currentFontSize}
          style={{ width: 86 }}
          onChange={(value) => setFontSize(Number(value))}
          options={FONT_SIZE_OPTIONS.map((size) => ({
            value: size,
            label: size,
          }))}
        />
        <Button
          size="small"
          disabled={inactive || currentFontSize >= 96}
          icon={<PlusOutlined />}
          onClick={() => setFontSize(Math.min(96, currentFontSize + 1))}
        />
      </div>
      <Button
        size="small"
        icon={<BoldOutlined />}
        disabled={inactive}
        type={editor?.isActive("bold") ? "primary" : "default"}
        onClick={() => editor?.chain().focus().toggleBold().run()}
      />
      <Button
        size="small"
        icon={<ItalicOutlined />}
        disabled={inactive}
        type={editor?.isActive("italic") ? "primary" : "default"}
        onClick={() => editor?.chain().focus().toggleItalic().run()}
      />
      <Button
        size="small"
        icon={<UnderlineOutlined />}
        disabled={inactive}
        type={editor?.isActive("underline") ? "primary" : "default"}
        onClick={() => editor?.chain().focus().toggleUnderline().run()}
      />
      <Button
        size="small"
        icon={<StrikethroughOutlined />}
        disabled={inactive}
        type={editor?.isActive("strike") ? "primary" : "default"}
        onClick={() => editor?.chain().focus().toggleStrike().run()}
      />
      <Button
        size="small"
        icon={<UnorderedListOutlined />}
        disabled={inactive}
        type={editor?.isActive("bulletList") ? "primary" : "default"}
        onClick={() => editor?.chain().focus().toggleBulletList().run()}
      />
      <Button
        size="small"
        icon={<OrderedListOutlined />}
        disabled={inactive}
        type={editor?.isActive("orderedList") ? "primary" : "default"}
        onClick={() => editor?.chain().focus().toggleOrderedList().run()}
      />
      <Button
        size="small"
        icon={<AlignLeftOutlined />}
        disabled={inactive}
        type={editor?.isActive({ textAlign: "left" }) ? "primary" : "default"}
        onClick={() => editor?.chain().focus().setTextAlign("left").run()}
      />
      <Button
        size="small"
        icon={<AlignCenterOutlined />}
        disabled={inactive}
        type={editor?.isActive({ textAlign: "center" }) ? "primary" : "default"}
        onClick={() => editor?.chain().focus().setTextAlign("center").run()}
      />
      <Button
        size="small"
        icon={<AlignRightOutlined />}
        disabled={inactive}
        type={editor?.isActive({ textAlign: "right" }) ? "primary" : "default"}
        onClick={() => editor?.chain().focus().setTextAlign("right").run()}
      />
      <Button
        size="small"
        icon={<LinkOutlined />}
        disabled={inactive}
        onClick={() => {
          const previousUrl = editor?.getAttributes("link").href || "";
          const url = window.prompt("Nhập URL liên kết", previousUrl);
          if (url === null) return;
          if (url.trim() === "") {
            editor?.chain().focus().unsetLink().run();
            return;
          }
          editor
            ?.chain()
            .focus()
            .extendMarkRange("link")
            .setLink({ href: url.trim() })
            .run();
        }}
      />
      <Button
        size="small"
        icon={<PictureOutlined />}
        disabled={inactive}
        onClick={() => {
          const src = window.prompt("Nhập URL ảnh");
          if (!src?.trim()) return;
          editor?.chain().focus().setImage({ src: src.trim() }).run();
        }}
      />
      <Popover
        content={tablePickerContent}
        trigger="click"
        open={tablePickerOpen && !inactive}
        onOpenChange={(open) => {
          setTablePickerOpen(open);
          if (!open) {
            setTableRowsHover(0);
            setTableColsHover(0);
          }
        }}
        placement="bottomLeft"
      >
        <Button size="small" icon={<TableOutlined />} disabled={inactive}>
          Bảng
        </Button>
      </Popover>
      <Button
        size="small"
        disabled={inactive}
        onClick={() => editor?.chain().focus().addRowAfter().run()}
      >
        + Hàng
      </Button>
      <Button
        size="small"
        disabled={inactive}
        onClick={() => editor?.chain().focus().addColumnAfter().run()}
      >
        + Cột
      </Button>
      <Button
        size="small"
        disabled={inactive}
        onClick={() => editor?.chain().focus().deleteTable().run()}
      >
        Xóa bảng
      </Button>
      <Button
        size="small"
        disabled={inactive}
        onClick={() => editor?.chain().focus().undo().run()}
      >
        Undo
      </Button>
      <Button
        size="small"
        disabled={inactive}
        onClick={() => editor?.chain().focus().redo().run()}
      >
        Redo
      </Button>
      <Modal
        title="Tạo bảng tùy chỉnh"
        open={customTableOpen}
        onCancel={() => setCustomTableOpen(false)}
        onOk={() => {
          insertTable(
            Math.max(1, customRows || 1),
            Math.max(1, customCols || 1),
          );
          setCustomTableOpen(false);
        }}
        okText="Tạo bảng"
        cancelText="Hủy"
      >
        <Space direction="vertical" style={{ width: "100%" }}>
          <label>Số hàng</label>
          <InputNumber
            min={1}
            max={50}
            value={customRows}
            onChange={(v) => setCustomRows(Number(v || 1))}
            style={{ width: "100%" }}
          />
          <label>Số cột</label>
          <InputNumber
            min={1}
            max={20}
            value={customCols}
            onChange={(v) => setCustomCols(Number(v || 1))}
            style={{ width: "100%" }}
          />
        </Space>
      </Modal>
    </div>
  );
};

export default DocumentTemplateToolbar;
