import React, { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Table,
  Button,
  Modal,
  Form,
  Input,
  InputNumber,
  Select,
  Switch,
  Tag,
  message,
  Tooltip,
  Popconfirm,
  Badge,
  Descriptions,
  Spin,
  Card,
  Pagination,
  Tabs,
  Upload,
  Popover,
  Space,
} from "antd";
import {
  PlusOutlined,
  MinusOutlined,
  EditOutlined,
  DeleteOutlined,
  FileTextOutlined,
  CodeOutlined,
  TagOutlined,
  EyeOutlined,
  SearchOutlined,
  CloudUploadOutlined,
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
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { Extension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyle } from "@tiptap/extension-text-style";
import FontFamily from "@tiptap/extension-font-family";
import Color from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import { Table as TableExtension } from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableHeader from "@tiptap/extension-table-header";
import TableCell from "@tiptap/extension-table-cell";
import Placeholder from "@tiptap/extension-placeholder";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import Typography from "@tiptap/extension-typography";
import documentTypeService, {
  DocumentType,
} from "../../../services/documentTypeService";
import workflowService from "../../../services/workflowService";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { showErrorNotification } from "../../../utils/notificationUtils";
import * as mammoth from "mammoth";
import {
  finalizeTemplateHtml,
} from "@/utils/documentTemplateHtml";
import settingsService from "@/services/settingsService";
import {
  formatExtList,
  getAllowedTemplateExtensions,
} from "@/utils/allowedFileExtensions";
import TemplateMarginRuler, {
  type TemplateParagraphIndentMm,
} from "@/components/editor/TemplateMarginRuler";

const { Option } = Select;

type AdminTabKey = "types" | "templates";

const COLOR_OPTIONS = [
  { value: "blue", label: "🔵 Xanh dương" },
  { value: "green", label: "🟢 Xanh lá" },
  { value: "purple", label: "🟣 Tím" },
  { value: "orange", label: "🟠 Cam" },
  { value: "cyan", label: "🩵 Xanh cyan" },
  { value: "volcano", label: "🔴 Đỏ" },
  { value: "gold", label: "🟡 Vàng" },
  { value: "magenta", label: "🌸 Hồng" },
];

const FONT_FAMILY_OPTIONS = [
  { value: "Times New Roman", label: "Times New Roman" },
  { value: "Arial", label: "Arial" },
  { value: "Calibri", label: "Calibri" },
  { value: "Tahoma", label: "Tahoma" },
  { value: "Verdana", label: "Verdana" },
  { value: "Roboto", label: "Roboto" },
];

const FONT_SIZE_OPTIONS = [10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32];

const FontSize = Extension.create({
  name: "fontSize",
  addOptions() {
    return {
      types: ["textStyle"],
    };
  },
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element: HTMLElement) => element.style.fontSize || null,
            renderHTML: (attributes: { fontSize?: string | null }) => {
              if (!attributes.fontSize) return {};
              return { style: `font-size: ${attributes.fontSize}` };
            },
          },
        },
      },
    ];
  },
});

const ParagraphIndent = Extension.create({
  name: "paragraphIndent",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          marginLeft: {
            default: null,
            parseHTML: (element: HTMLElement) => element.style.marginLeft || null,
            renderHTML: (attributes: { marginLeft?: string | null }) =>
              attributes.marginLeft
                ? { style: `margin-left:${attributes.marginLeft}` }
                : {},
          },
          textIndent: {
            default: null,
            parseHTML: (element: HTMLElement) => element.style.textIndent || null,
            renderHTML: (attributes: { textIndent?: string | null }) =>
              attributes.textIndent
                ? { style: `text-indent:${attributes.textIndent}` }
                : {},
          },
        },
      },
    ];
  },
});

const CustomTable = TableExtension.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      borderMode: {
        default: "all",
        parseHTML: (element: HTMLElement) =>
          element.getAttribute("data-border-mode") || "all",
        renderHTML: (attributes: { borderMode?: string }) => {
          const borderMode = attributes.borderMode || "all";
          return {
            "data-border-mode": borderMode,
            class: borderMode === "none" ? "table-border-none" : "table-border-all",
          };
        },
      },
    };
  },
});

const tiptapExtensions = [
  StarterKit,
  Underline,
  TextStyle,
  FontFamily,
  FontSize,
  ParagraphIndent,
  Color,
  TextAlign.configure({ types: ["heading", "paragraph"] }),
  Highlight.configure({ multicolor: true }),
  Link.configure({
    openOnClick: true,
    autolink: true,
    defaultProtocol: "https",
  }),
  Image.configure({ allowBase64: true }),
  CustomTable.configure({ resizable: true }),
  TableRow,
  TableHeader,
  TableCell,
  Placeholder.configure({
    placeholder: "Nhập/dán nội dung biểu mẫu tại đây...",
  }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Subscript,
  Superscript,
  Typography,
];

const TemplateToolbar: React.FC<{
  editor: Editor | null;
  disabled?: boolean;
}> = ({ editor, disabled }) => {
  const inactive = !editor || disabled;
  const [, setTick] = useState(0);
  const [tablePickerOpen, setTablePickerOpen] = useState(false);
  const [tableRowsHover, setTableRowsHover] = useState(0);
  const [tableColsHover, setTableColsHover] = useState(0);
  const [customTableOpen, setCustomTableOpen] = useState(false);
  const [customRows, setCustomRows] = useState<number>(3);
  const [customCols, setCustomCols] = useState<number>(3);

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
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 6,
        border: "1px solid #e2e8f0",
        borderRadius: 10,
        padding: 8,
        background: "#f8fafc",
      }}
    >
      <Select
        size="small"
        disabled={inactive}
        value={currentFontFamily}
        onChange={(value) =>
          editor?.chain().focus().setFontFamily(value).run()
        }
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
      <div style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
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
        disabled={inactive}
        type={editor?.isActive("heading", { level: 1 }) ? "primary" : "default"}
        onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
      >
        H1
      </Button>
      <Button
        size="small"
        disabled={inactive}
        type={editor?.isActive("heading", { level: 2 }) ? "primary" : "default"}
        onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
      >
        H2
      </Button>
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
          insertTable(Math.max(1, customRows || 1), Math.max(1, customCols || 1));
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

const DocumentTypesPage: React.FC = () => {
  const isMobile = useMediaQuery("(max-width: 768px)");
  const isTablet = useMediaQuery("(min-width: 769px) and (max-width: 1024px)");
  const isCompact = isMobile || isTablet;
  const [adminTab, setAdminTab] = React.useState<AdminTabKey>("types");
  const [searchParams, setSearchParams] = useSearchParams();

  // URL state
  const search = searchParams.get("q") || "";
  const page = Number(searchParams.get("page")) || 1;
  const pageSize = Number(searchParams.get("limit")) || 10;

  const [types, setTypes] = useState<DocumentType[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<DocumentType | null>(null);
  const [form] = Form.useForm();
  const [messageApi, contextHolder] = message.useMessage();
  const [viewing, setViewing] = useState<DocumentType | null>(null);
  const [workflowOptions, setWorkflowOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const [templateTypeId, setTemplateTypeId] = useState<number | null>(null);
  const [templateDraft, setTemplateDraft] = useState<string>("");
  const [searchInput, setSearchInput] = useState(search);
  const [isSearchComposing, setIsSearchComposing] = useState(false);
  const [generalSettings, setGeneralSettings] = useState<{
    allowedExts?: string;
  } | null>(null);
  const [paragraphIndent, setParagraphIndent] =
    useState<TemplateParagraphIndentMm>({
      left: 0,
      firstLine: 0,
  });

  const allowedTemplateExts = useMemo(
    () => getAllowedTemplateExtensions(generalSettings?.allowedExts),
    [generalSettings],
  );
  const allowedTemplateAccept = allowedTemplateExts.join(",");
  const allowedTemplateLabel = formatExtList(
    allowedTemplateExts,
    "chưa cấu hình",
  );

  const selectedTemplateType =
    templateTypeId != null
      ? (types.find((t) => t.id === templateTypeId) ?? null)
      : null;

  const templateEditor = useEditor({
    extensions: tiptapExtensions,
    content: templateDraft || "<p></p>",
    editable: !selectedTemplateType?.isSystem,
    onUpdate: ({ editor }) => {
      setTemplateDraft(editor.getHTML());
    },
    editorProps: {
      attributes: {
        class: "template-admin-tiptap",
      },
    },
  });

  const applyParagraphIndent = (indent: TemplateParagraphIndentMm) => {
    if (!templateEditor) return;
    const marginLeft = `${Math.max(0, indent.left).toFixed(1)}mm`;
    const textIndent = `${indent.firstLine.toFixed(1)}mm`;
    if (templateEditor.isActive("heading")) {
      templateEditor
        .chain()
        .focus()
        .updateAttributes("heading", { marginLeft, textIndent })
        .run();
      return;
    }
    templateEditor
      .chain()
      .focus()
      .updateAttributes("paragraph", { marginLeft, textIndent })
      .run();
  };

  useEffect(() => {
    settingsService
      .getByGroup("general")
      .then(setGeneralSettings)
      .catch(() => {});
  }, []);

  const updateParams = (
    updates: Record<string, string | number | undefined>,
  ) => {
    const newParams = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (
        value === undefined ||
        value === "" ||
        (key === "page" && value === 1)
      ) {
        newParams.delete(key);
      } else {
        newParams.set(key, String(value));
      }
    });
    setSearchParams(newParams, { replace: true });
  };

  const fetchTypes = async () => {
    try {
      setLoading(true);
      const [typesRes, wfData] = await Promise.all([
        documentTypeService.getDocTypes({ limit: 100 }),
        workflowService.getWorkflows({ limit: 1000 }),
      ]);
      setTypes(typesRes.data);
      const wfList = Array.isArray(wfData)
        ? wfData
        : ((wfData as any).data ?? []);
      setWorkflowOptions(
        wfList.map((w: any) => ({
          value: String(w.id),
          label: `${w.name} (${w.WorkflowSteps?.length ?? 0} bước)`,
        })),
      );
    } catch {
      showErrorNotification("Không thể tải danh sách loại văn bản!");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTypes();
  }, []);

  useEffect(() => {
    if (templateTypeId != null) return;
    if (types.length === 0) return;
    const first = types.find((t) => t.status === "active") ?? types[0];
    setTemplateTypeId(first?.id ?? null);
  }, [types, templateTypeId]);

  useEffect(() => {
    if (templateTypeId == null) return;
    const t = types.find((x) => x.id === templateTypeId);
    setTemplateDraft(t?.template ?? "");
  }, [templateTypeId, types]);

  useEffect(() => {
    if (!isSearchComposing) {
      setSearchInput(search);
    }
  }, [search, isSearchComposing]);

  useEffect(() => {
    if (!templateEditor) return;
    if (templateEditor.getHTML() === (templateDraft || "<p></p>")) return;
    templateEditor.commands.setContent(templateDraft || "<p></p>", {
      emitUpdate: false,
    });
  }, [templateDraft, templateEditor]);

  useEffect(() => {
    if (!templateEditor) return;
    const syncIndentFromSelection = () => {
      const attrs = templateEditor.isActive("heading")
        ? templateEditor.getAttributes("heading")
        : templateEditor.getAttributes("paragraph");
      const marginLeftMm = Number.parseFloat(String(attrs.marginLeft ?? "0")) || 0;
      const textIndentMm = Number.parseFloat(String(attrs.textIndent ?? "0")) || 0;
      setParagraphIndent({ left: Math.max(0, marginLeftMm), firstLine: textIndentMm });
    };
    syncIndentFromSelection();
    templateEditor.on("selectionUpdate", syncIndentFromSelection);
    return () => {
      templateEditor.off("selectionUpdate", syncIndentFromSelection);
    };
  }, [templateEditor]);

  useEffect(() => {
    if (!templateEditor) return;
    templateEditor.setEditable(!selectedTemplateType?.isSystem);
  }, [selectedTemplateType?.isSystem, templateEditor]);

  const commitSearch = (value: string) => {
    updateParams({ q: value, page: 1 });
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchInput(value);
    if (!isSearchComposing) {
      commitSearch(value);
    }
  };

  const handleSearchCompositionStart = () => {
    setIsSearchComposing(true);
  };

  const handleSearchCompositionEnd = (
    e: React.CompositionEvent<HTMLInputElement>,
  ) => {
    const value = e.currentTarget.value;
    setIsSearchComposing(false);
    setSearchInput(value);
    commitSearch(value);
  };

  const openCreate = () => {
    setEditing(null);
    setOpen(true);
  };

  const openEdit = (r: DocumentType) => {
    setEditing(r);
    setOpen(true);
  };

  const handleAfterOpen = (visible: boolean) => {
    if (!visible) return;
    form.resetFields();
    if (editing) {
      form.setFieldsValue({
        code: editing.code ?? "",
        name: editing.name ?? "",
        prefix: editing.prefix ?? `${editing.code}-{YYYY}-{SEQ}`,
        description: editing.description ?? "",
        template: editing.template ?? "",
        defaultWorkflow: editing.defaultWorkflowId
          ? String(editing.defaultWorkflowId)
          : undefined,
        color: editing.color ?? undefined,
        isActive: editing.status !== "inactive",
      });
    } else {
      form.setFieldsValue({ isActive: true, template: "" });
    }
  };

  const handleClose = () => {
    setOpen(false);
    setEditing(null);
    form.resetFields();
  };

  const handleUploadWord = async (file: File) => {
    if (templateTypeId == null) {
      message.warning("Vui lòng chọn loại văn bản trước khi tải lên biểu mẫu!");
      return false;
    }

    const ext =
      "." +
      String(file.name ?? "")
        .split(".")
        .pop()
        ?.toLowerCase();
    if (!allowedTemplateExts.includes(ext)) {
      messageApi.warning(
        `Định dạng ${ext} không được phép. Biểu mẫu Word chỉ chấp nhận: ${allowedTemplateLabel}`,
      );
      return false;
    }

    const reader = new FileReader();
    reader.onload = async (e) => {
      const arrayBuffer = e.target?.result as ArrayBuffer;
      try {
        setLoading(true);
        const result = await mammoth.convertToHtml({
          arrayBuffer: arrayBuffer,
        });
        const html = result.value; // The generated HTML

        const normalizedHtml = finalizeTemplateHtml(html);

        // Cập nhật lên server
        await documentTypeService.updateDocType(templateTypeId, {
          template: normalizedHtml,
        });

        setTemplateDraft(normalizedHtml);
        message.success("Đã tải lên và chuyển đổi biểu mẫu Word thành công!");
        fetchTypes();
      } catch (err) {
        console.error("Word conversion error:", err);
        message.error(
          "Không thể chuyển đổi file Word. Vui lòng thử lại hoặc dán nội dung trực tiếp.",
        );
      } finally {
        setLoading(false);
      }
    };
    reader.readAsArrayBuffer(file);
    return false; // Prevent default upload
  };

  const onSave = () => {
    form.validateFields().then(async (values) => {
      const payload = {
        name: values.name as string,
        code: values.code as string,
        description: (values.description as string) || undefined,
        prefix: (values.prefix as string) || undefined,
        template: (values.template as string) || undefined,
        color: (values.color as string) || undefined,
        defaultWorkflowId: values.defaultWorkflow
          ? Number(values.defaultWorkflow)
          : undefined,
        status: (values.isActive ? "active" : "inactive") as
          | "active"
          | "inactive",
      };
      try {
        if (editing) {
          await documentTypeService.updateDocType(editing.id, payload);
          messageApi.success("Đã cập nhật loại văn bản");
        } else {
          await documentTypeService.createDocType(payload);
          messageApi.success("Đã thêm loại văn bản mới");
        }
        handleClose();
        fetchTypes();
      } catch (err: any) {
        console.error("DocumentType save error:", err);
        const msg = err?.response?.data?.message;
        const text = Array.isArray(msg)
          ? msg[0]
          : msg || "Thao tác thất bại, vui lòng thử lại";
        showErrorNotification(text);
      }
    });
  };

  const onDelete = async (r: DocumentType) => {
    try {
      await documentTypeService.deleteDocType(r.id);
      messageApi.success("Đã xóa loại văn bản");
      fetchTypes();
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      const text = Array.isArray(msg)
        ? msg[0]
        : msg || "Không thể xóa loại văn bản này";
      showErrorNotification(text);
    }
  };

  const columns = [
    {
      title: "Mã loại",
      dataIndex: "code",
      width: 100,
      render: (code: string, r: DocumentType) => (
        <Tag
          color={r.color || "blue"}
          style={{
            fontWeight: 700,
            fontSize: 13,
            minWidth: 40,
            textAlign: "center",
            margin: 0,
            borderRadius: 999,
            padding: "2px 10px",
          }}
        >
          {code}
        </Tag>
      ),
    },
    {
      title: "Tên loại văn bản",
      dataIndex: "name",
      width: 200,
      render: (name: string, r: DocumentType) => (
        <span
          className="text-clamp-1 font-semibold text-gray-800"
          style={{ cursor: "pointer" }}
          onClick={() => setViewing(r)}
          title={name}
        >
          {name}
        </span>
      ),
    },
    {
      title: "Mô tả",
      dataIndex: "description",
      width: 250,
      render: (t: string) => (
        <span className="text-clamp-2 text-sm text-gray-500" title={t}>
          {t ?? "—"}
        </span>
      ),
    },
    {
      title: "Lượt dùng",
      width: 100,
      align: "center" as const,
      render: (_: unknown, r: DocumentType) => (
        <Badge
          count={r.docCount ?? 0}
          showZero
          color={(r.docCount ?? 0) > 0 ? "var(--primary)" : "#94a3b8"}
          style={{ fontSize: 11 }}
        />
      ),
    },
    {
      title: "Trạng thái",
      dataIndex: "status",
      width: 120,
      render: (v: string) => (
        <span
          className={`status-badge ${v === "active" ? "active" : "inactive"}`}
        >
          {v === "active" ? "Hoạt động" : "Ngừng"}
        </span>
      ),
    },
    {
      title: "",
      width: 100,
      fixed: "right" as const,
      render: (_: unknown, r: DocumentType) => (
        <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
          <Tooltip title="Xem chi tiết">
            <Button
              type="text"
              size="small"
              icon={<EyeOutlined />}
              onClick={() => setViewing(r)}
              style={{ borderRadius: 8 }}
            />
          </Tooltip>
          <Tooltip title="Chỉnh sửa">
            <Button
              type="text"
              size="small"
              icon={<EditOutlined />}
              onClick={() => openEdit(r)}
              style={{
                border: "1px solid #e2e8f0",
                background: "#fff",
                borderRadius: 8,
              }}
            />
          </Tooltip>
          {!r.isSystem && (
            <Tooltip title="Xóa">
              <Popconfirm
                title="Xóa loại văn bản?"
                description={`Xóa "${r.name}"?`}
                onConfirm={() => onDelete(r)}
                okText="Xóa"
                okType="danger"
                cancelText="Hủy"
              >
                <Button
                  type="text"
                  size="small"
                  icon={<DeleteOutlined />}
                  danger
                  style={{
                    border: "1px solid #fee2e2",
                    background: "#fff",
                    borderRadius: 8,
                  }}
                />
              </Popconfirm>
            </Tooltip>
          )}
        </div>
      ),
    },
  ];

  const filteredData = types.filter(
    (t) =>
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.code.toLowerCase().includes(search.toLowerCase()),
  );

  // No longer resetting mobilePage directly here as URL updates handle it.

  const pagedForMobile = (() => {
    const start = (page - 1) * pageSize;
    return filteredData.slice(start, start + pageSize);
  })();

  return (
    <div>
      {contextHolder}
      <div className="content-card">
        <Tabs
          className="document-types-main-tabs"
          activeKey={adminTab}
          onChange={(k) => setAdminTab(k as AdminTabKey)}
          items={[
            { key: "types", label: "Loại văn bản" },
            { key: "templates", label: "Biểu mẫu" },
          ]}
        />

        {adminTab === "types" ? (
          <>
            <div
              style={{
                padding: isCompact ? "12px 12px" : "16px 24px",
                borderBottom: "1px solid var(--border-light)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: isCompact ? "stretch" : "center",
                flexDirection: isCompact ? "column" : "row",
                gap: isCompact ? 12 : 0,
              }}
            >
              <Input
                placeholder="Tìm theo tên hoặc mã loại..."
                prefix={<SearchOutlined />}
                style={{ width: isCompact ? "100%" : 280, borderRadius: 8 }}
                allowClear
                value={searchInput}
                onChange={handleSearchChange}
                onCompositionStart={handleSearchCompositionStart}
                onCompositionEnd={handleSearchCompositionEnd}
              />
              <Button
                className="btn-premium-add"
                type="primary"
                icon={<PlusOutlined />}
                onClick={openCreate}
                block={isCompact}
              >
                Thêm loại văn bản
              </Button>
            </div>
            <Spin spinning={loading}>
              {isCompact ? (
                <div style={{ padding: "12px 12px 16px" }}>
                  {pagedForMobile.length === 0 ? (
                    <div
                      style={{
                        padding: 24,
                        textAlign: "center",
                        color: "var(--gray-400)",
                      }}
                    >
                      Không có loại văn bản
                    </div>
                  ) : (
                    <>
                      {pagedForMobile.map((r) => (
                        <Card
                          key={r.id}
                          size="small"
                          style={{
                            marginBottom: 12,
                            opacity: r.status !== "active" ? 0.6 : 1,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              gap: 12,
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 8,
                                  flexWrap: "wrap",
                                }}
                              >
                                <Tag
                                  color={r.color || "blue"}
                                  style={{ margin: 0, fontWeight: 800 }}
                                >
                                  {r.code}
                                </Tag>
                                <div
                                  style={{
                                    fontWeight: 900,
                                    color: "var(--gray-800)",
                                    cursor: "pointer",
                                  }}
                                  onClick={() => setViewing(r)}
                                >
                                  <span
                                    style={{
                                      display: "inline-block",
                                      maxWidth: 220,
                                      overflow: "hidden",
                                      textOverflow: "ellipsis",
                                      whiteSpace: "nowrap",
                                      verticalAlign: "bottom",
                                    }}
                                  >
                                    {r.name}
                                  </span>
                                </div>
                                <span
                                  className={`status-badge ${r.status === "active" ? "active" : "inactive"}`}
                                >
                                  {r.status === "active"
                                    ? "Hoạt động"
                                    : "Ngừng"}
                                </span>
                              </div>
                              <div
                                style={{
                                  marginTop: 8,
                                  color: "var(--gray-600)",
                                  display: "-webkit-box",
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: "vertical",
                                  overflow: "hidden",
                                }}
                              >
                                {r.description || "—"}
                              </div>
                              <div
                                style={{
                                  marginTop: 8,
                                  color: "var(--gray-500)",
                                  fontSize: 12,
                                }}
                              >
                                Lượt dùng: <strong>{r.docCount ?? 0}</strong>
                              </div>
                            </div>
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 6,
                              }}
                            >
                              <Button
                                type="text"
                                icon={<EyeOutlined />}
                                onClick={() => setViewing(r)}
                              >
                                Xem
                              </Button>
                              <Button
                                type="text"
                                icon={<EditOutlined />}
                                onClick={() => openEdit(r)}
                              >
                                Sửa
                              </Button>
                              {!r.isSystem && (
                                <Popconfirm
                                  title="Xóa loại văn bản?"
                                  description={`Xóa "${r.name}"?`}
                                  onConfirm={() => onDelete(r)}
                                  okText="Xóa"
                                  okType="danger"
                                  cancelText="Hủy"
                                >
                                  <Button
                                    type="text"
                                    danger
                                    icon={<DeleteOutlined />}
                                  >
                                    Xóa
                                  </Button>
                                </Popconfirm>
                              )}
                            </div>
                          </div>
                        </Card>
                      ))}
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "center",
                          paddingTop: 4,
                        }}
                      >
                        <Pagination
                          current={page}
                          pageSize={pageSize}
                          total={filteredData.length}
                          onChange={(p, ps) =>
                            updateParams({ page: p, limit: ps })
                          }
                          showSizeChanger
                          pageSizeOptions={["5", "10", "15", "20", "50"]}
                        />
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <Table
                  columns={columns}
                  dataSource={filteredData}
                  rowKey="id"
                  pagination={{
                    current: page,
                    pageSize: pageSize,
                    showSizeChanger: true,
                    pageSizeOptions: ["5", "10", "15", "20"],
                    onChange: (p, ps) => updateParams({ page: p, limit: ps }),
                  }}
                  size="middle"
                  rowClassName={(r) =>
                    r.status !== "active" ? "opacity-50" : ""
                  }
                  className="responsive-table"
                  scroll={{ x: "max-content", y: 400 }}
                />
              )}
            </Spin>
          </>
        ) : (
          <div
            className="template-admin-wrap"
            style={{ padding: isCompact ? "12px 12px 16px" : "16px 24px" }}
          >
            <Card
              size="small"
              className="template-admin-card template-admin-preview-card"
              title={
                <span
                  style={{
                    fontWeight: 700,
                    fontSize: 13,
                    color: "#64748b",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <FileTextOutlined /> CHỈNH SỬA & XEM TRỰC TIẾP
                </span>
              }
              style={{ borderRadius: 12 }}
              bodyStyle={{ padding: 12 }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <Select
                  showSearch
                  placeholder="Chọn loại để chỉnh template"
                  value={templateTypeId != null ? String(templateTypeId) : undefined}
                  onChange={(v) => setTemplateTypeId(Number(v))}
                  style={{ width: isCompact ? "100%" : 420, maxWidth: "100%" }}
                  options={types.map((t) => ({
                    value: String(t.id),
                    label: `${t.code} - ${t.name}`,
                  }))}
                />

                <div
                  className="template-admin-actions"
                  style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
                >
                  <Upload
                    beforeUpload={handleUploadWord}
                    showUploadList={false}
                    accept={allowedTemplateAccept || ".doc,.docx"}
                    disabled={allowedTemplateExts.length === 0}
                  >
                    <Button
                      icon={<CloudUploadOutlined />}
                      style={{ borderRadius: 8 }}
                      disabled={allowedTemplateExts.length === 0}
                    >
                      Tải file Word ({allowedTemplateLabel})
                    </Button>
                  </Upload>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    style={{
                      borderRadius: 8,
                      background: "var(--primary-gradient)",
                      border: "none",
                    }}
                    onClick={async () => {
                      if (templateTypeId == null) {
                        message.warning("Chọn loại văn bản trước.");
                        return;
                      }
                      try {
                        const normalized = finalizeTemplateHtml(templateDraft);
                        await documentTypeService.updateDocType(templateTypeId, {
                          template: normalized.trim() ? normalized : undefined,
                        });
                        message.success("Đã lưu biểu mẫu thành công!");
                        fetchTypes();
                      } catch (err: any) {
                        const msg = err?.response?.data?.message ?? err?.message;
                        const text = Array.isArray(msg) ? msg[0] : msg || "Lưu thất bại";
                        showErrorNotification(text);
                      }
                    }}
                    disabled={!!selectedTemplateType?.isSystem}
                  >
                    Lưu nội dung
                  </Button>
                </div>

                <TemplateToolbar
                  editor={templateEditor}
                  disabled={!!selectedTemplateType?.isSystem}
                />

                <div
                  style={{
                    color: "#64748b",
                    fontSize: 12,
                    lineHeight: 1.5,
                  }}
                >
                  {selectedTemplateType?.isSystem
                    ? "Loại hệ thống: chỉ xem, không chỉnh sửa."
                    : "Chỉnh sửa trực tiếp ngay trên khung A4 bên dưới."}
                </div>

                <div
                  className="template-admin-preview-shell template-html-preview"
                  style={{
                    background: "#f3f4f6",
                    padding: isCompact ? 8 : 16,
                    minHeight: 740,
                    maxHeight: 780,
                    overflow: "auto",
                    borderRadius: 10,
                  }}
                >
                  <div className="template-admin-editor-stack">
                    <TemplateMarginRuler
                      indent={paragraphIndent}
                      onIndentChange={(indent) => {
                        setParagraphIndent(indent);
                        applyParagraphIndent(indent);
                      }}
                      disabled={!!selectedTemplateType?.isSystem}
                    />
                    <div
                      className="template-admin-sheet"
                      style={
                        {
                          "--page-margin-left": "30mm",
                          "--page-margin-right": "20mm",
                          "--page-margin-top": "20mm",
                          "--page-margin-bottom": "20mm",
                        } as React.CSSProperties
                      }
                    >
                      <EditorContent editor={templateEditor} />
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>

      <Modal
        title={
          <div className="flex items-center gap-2">
            <FileTextOutlined style={{ color: "#4f46e5" }} />
            <span>
              {editing ? `Sửa loại — ${editing.name}` : "Thêm loại văn bản mới"}
            </span>
          </div>
        }
        open={open}
        onOk={onSave}
        onCancel={handleClose}
        okText={editing ? "Cập nhật" : "Thêm mới"}
        cancelText="Hủy"
        width={isCompact ? "100%" : 900}
        centered
        afterOpenChange={handleAfterOpen}
      >
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isCompact ? "1fr" : "1fr 1fr",
              gap: 20,
            }}
          >
            <div>
              <Form.Item
                name="code"
                label={
                  <>
                    <CodeOutlined /> Mã loại
                  </>
                }
                rules={[
                  { required: true, message: "Nhập mã loại" },
                  {
                    pattern: /^[A-Z]{2,6}$/,
                    message: "Chỉ gồm 2-6 chữ IN HOA",
                  },
                ]}
              >
                <Input
                  placeholder="VD: CV, QD, TB..."
                  style={{
                    fontFamily: "monospace",
                    fontWeight: 700,
                    textTransform: "uppercase",
                  }}
                  disabled={!!editing && !!editing.isSystem}
                  onChange={(e) => {
                    const v = e.target.value.toUpperCase();
                    form.setFieldValue("code", v);
                    if (!editing)
                      form.setFieldValue("prefix", `${v}-{YYYY}-{SEQ}`);
                  }}
                />
              </Form.Item>

              <Form.Item
                name="name"
                label={
                  <>
                    <TagOutlined /> Tên loại
                  </>
                }
                rules={[{ required: true, message: "Nhập tên loại" }]}
              >
                <Input placeholder="Công văn, Quyết định..." />
              </Form.Item>

              <Form.Item
                name="prefix"
                label={
                  <>
                    <CodeOutlined /> Tiền tố số hiệu
                  </>
                }
                tooltip="{YYYY} = năm, {SEQ} = số thứ tự tự tăng"
                rules={[{ required: true, message: "Nhập tiền tố" }]}
              >
                <Input
                  placeholder="VD: CV-{YYYY}-{SEQ}"
                  style={{ fontFamily: "monospace" }}
                />
              </Form.Item>

              <Form.Item name="description" label="Mô tả">
                <Input.TextArea
                  rows={4}
                  placeholder="Mô tả ngắn về loại văn bản này..."
                />
              </Form.Item>
            </div>

            <div>
              <Form.Item name="defaultWorkflow" label="Quy trình mặc định">
                <Select placeholder="Chọn quy trình ký">
                  {workflowOptions.map((w) => (
                    <Option key={w.value} value={w.value}>
                      {w.label}
                    </Option>
                  ))}
                </Select>
              </Form.Item>

              <Form.Item name="color" label="Màu nhãn">
                <Select>
                  {COLOR_OPTIONS.map((c) => (
                    <Option key={c.value} value={c.value}>
                      <Tag color={c.value}>{c.label}</Tag>
                    </Option>
                  ))}
                </Select>
              </Form.Item>

              <Form.Item
                name="isActive"
                label="Trạng thái"
                valuePropName="checked"
              >
                <Switch checkedChildren="Hoạt động" unCheckedChildren="Ngừng" />
              </Form.Item>

              <Form.Item noStyle shouldUpdate>
                {() => {
                  const code = form.getFieldValue("code") || "CV";
                  const color = form.getFieldValue("color") || "blue";
                  const name = form.getFieldValue("name") || "Công văn";
                  const prefix =
                    form.getFieldValue("prefix") || "CV-{YYYY}-{SEQ}";
                  const previewNumber = prefix
                    .replace("{YYYY}", "2026")
                    .replace("{SEQ}", "0042");
                  return (
                    <div
                      style={{
                        padding: "14px 16px",
                        background: "linear-gradient(135deg, #f8fafc, #f1f5f9)",
                        border: "1px solid #e2e8f0",
                        borderRadius: 10,
                        marginTop: 8,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 11,
                          color: "#94a3b8",
                          marginBottom: 8,
                          fontWeight: 600,
                          letterSpacing: 0.5,
                        }}
                      >
                        XEM TRƯỚC
                      </div>
                      <div className="flex items-center gap-3">
                        <Tag
                          color={color}
                          style={{ fontWeight: 700, fontSize: 13 }}
                        >
                          {code}
                        </Tag>
                        <span className="font-semibold text-gray-800">
                          {name}
                        </span>
                        <span
                          style={{
                            marginLeft: "auto",
                            fontFamily: "monospace",
                            fontSize: 12,
                            color: "#7c3aed",
                            background: "#f5f3ff",
                            padding: "2px 10px",
                            borderRadius: 4,
                          }}
                        >
                          {previewNumber}
                        </span>
                      </div>
                    </div>
                  );
                }}
              </Form.Item>
            </div>
          </div>
        </Form>
      </Modal>

      <Modal
        title={viewing ? `Chi tiết loại văn bản — ${viewing.name}` : ""}
        open={!!viewing}
        onCancel={() => setViewing(null)}
        footer={null}
        width={isCompact ? "100%" : 720}
      >
        {viewing && (
          <Descriptions column={isCompact ? 1 : 2} bordered size="small">
            <Descriptions.Item label="Mã loại">
              <Tag color={viewing.color} style={{ fontWeight: 700 }}>
                {viewing.code}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Tên loại văn bản">
              {viewing.name}
            </Descriptions.Item>
            <Descriptions.Item label="Tiền tố số hiệu" span={2}>
              <code style={{ fontFamily: "monospace", color: "#7c3aed" }}>
                {viewing.prefix || "—"}
              </code>
            </Descriptions.Item>
            <Descriptions.Item label="Quy trình mặc định" span={2}>
              {workflowOptions.find(
                (w) => w.value === String(viewing.defaultWorkflowId),
              )?.label ??
                (viewing.defaultWorkflowId || "—")}
            </Descriptions.Item>
            <Descriptions.Item label="Văn bản đã dùng">
              <Badge
                count={viewing.docCount ?? 0}
                showZero
                color={(viewing.docCount ?? 0) > 0 ? "#4f46e5" : "#94a3b8"}
              />
            </Descriptions.Item>
            <Descriptions.Item label="Trạng thái">
              <span
                className={`status-badge ${viewing.status === "active" ? "active" : "inactive"}`}
              >
                {viewing.status === "active" ? "Hoạt động" : "Ngưng"}
              </span>
            </Descriptions.Item>
            <Descriptions.Item label="Loại hệ thống" span={2}>
              {viewing.isSystem ? "Có (không thể xóa)" : "Không"}
            </Descriptions.Item>
            <Descriptions.Item label="Mô tả" span={2}>
              {viewing.description || (
                <span className="text-empty">Chưa có mô tả</span>
              )}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </div>
  );
};

export default DocumentTypesPage;
