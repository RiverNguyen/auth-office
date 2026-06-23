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

export const FONT_FAMILY_OPTIONS = [
  { value: "Times New Roman", label: "Times New Roman" },
  { value: "Arial", label: "Arial" },
  { value: "Calibri", label: "Calibri" },
  { value: "Tahoma", label: "Tahoma" },
  { value: "Verdana", label: "Verdana" },
  { value: "Roboto", label: "Roboto" },
];

export const FONT_SIZE_OPTIONS = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32];

const FontSize = Extension.create({
  name: "fontSize",
  addOptions() {
    return { types: ["textStyle"] };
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

/** Giữ bố cục/style văn bản hành chính VN khi load HTML biểu mẫu. */
const VnTemplateAttributes = Extension.create({
  name: "vnTemplateAttributes",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          htmlStyle: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.getAttribute("style") || null,
            renderHTML: (attributes: { htmlStyle?: string | null }) =>
              attributes.htmlStyle ? { style: attributes.htmlStyle } : {},
          },
          htmlClass: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.getAttribute("class") || null,
            renderHTML: (attributes: { htmlClass?: string | null }) =>
              attributes.htmlClass ? { class: attributes.htmlClass } : {},
          },
          vnLayout: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.getAttribute("data-vn-layout"),
            renderHTML: (attributes: { vnLayout?: string | null }) =>
              attributes.vnLayout
                ? { "data-vn-layout": attributes.vnLayout }
                : {},
          },
        },
      },
      {
        types: ["table"],
        attributes: {
          htmlStyle: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.getAttribute("style") || null,
            renderHTML: (attributes: { htmlStyle?: string | null }) =>
              attributes.htmlStyle ? { style: attributes.htmlStyle } : {},
          },
          vnLayout: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.getAttribute("data-vn-layout"),
            renderHTML: (attributes: { vnLayout?: string | null }) =>
              attributes.vnLayout
                ? { "data-vn-layout": attributes.vnLayout }
                : {},
          },
          htmlClass: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.getAttribute("class") || null,
            renderHTML: (attributes: {
              htmlClass?: string | null;
              borderMode?: string;
            }) => {
              const classes = new Set(
                (attributes.htmlClass ?? "")
                  .split(/\s+/)
                  .map((c) => c.trim())
                  .filter(Boolean),
              );
              if (attributes.borderMode === "none") {
                classes.add("table-border-none");
              } else if (attributes.borderMode && attributes.borderMode !== "all") {
                classes.add(`table-border-${attributes.borderMode}`);
              }
              if (classes.size === 0) return {};
              return { class: [...classes].join(" ") };
            },
          },
        },
      },
    ];
  },
});

const CustomTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      cellStyle: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute("style"),
        renderHTML: (attributes: { cellStyle?: string | null }) =>
          attributes.cellStyle ? { style: attributes.cellStyle } : {},
      },
      htmlClass: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute("class") || null,
        renderHTML: (attributes: { htmlClass?: string | null }) =>
          attributes.htmlClass ? { class: attributes.htmlClass } : {},
      },
    };
  },
});

const CustomTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      cellStyle: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute("style"),
        renderHTML: (attributes: { cellStyle?: string | null }) =>
          attributes.cellStyle ? { style: attributes.cellStyle } : {},
      },
      htmlClass: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute("class") || null,
        renderHTML: (attributes: { htmlClass?: string | null }) =>
          attributes.htmlClass ? { class: attributes.htmlClass } : {},
      },
    };
  },
});

const CustomTable = TableExtension.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      borderMode: {
        default: "all",
        parseHTML: (element: HTMLElement) => {
          if (element.getAttribute("data-border-mode")) {
            return element.getAttribute("data-border-mode");
          }
          if (element.classList.contains("table-border-none")) return "none";
          return "all";
        },
        renderHTML: (attributes: { borderMode?: string }) => {
          const mode = attributes.borderMode || "all";
          return { "data-border-mode": mode };
        },
      },
    };
  },
});

export const createDocumentTiptapExtensions = (placeholder?: string) => [
  StarterKit,
  VnTemplateAttributes,
  Underline,
  TextStyle,
  FontFamily,
  FontSize,
  Color,
  TextAlign.configure({ types: ["heading", "paragraph"] }),
  Highlight.configure({ multicolor: true }),
  Link.configure({
    openOnClick: false,
    autolink: true,
    defaultProtocol: "https",
  }),
  Image.configure({ allowBase64: true }),
  CustomTable.configure({ resizable: true }),
  TableRow,
  CustomTableHeader,
  CustomTableCell,
  Placeholder.configure({
    placeholder: placeholder ?? "Nhập nội dung...",
  }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Subscript,
  Superscript,
  Typography,
];
