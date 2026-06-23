import JSZip from "jszip";

type RunStyle = {
  color?: string;
  backgroundColor?: string;
};

type StyledChar = RunStyle & {
  char: string;
};

type ParagraphStyle = {
  text: string;
  style: string;
};

type TableStyle = {
  columnWidths: string[];
};

const HIGHLIGHT_COLORS: Record<string, string> = {
  black: "#000000",
  blue: "#0000ff",
  cyan: "#00ffff",
  darkBlue: "#000080",
  darkCyan: "#008080",
  darkGray: "#808080",
  darkGreen: "#008000",
  darkMagenta: "#800080",
  darkRed: "#800000",
  darkYellow: "#808000",
  green: "#00ff00",
  lightGray: "#c0c0c0",
  magenta: "#ff00ff",
  red: "#ff0000",
  white: "#ffffff",
  yellow: "#ffff00",
};

function localName(node: Element): string {
  return node.localName || node.nodeName.replace(/^.*:/, "");
}

function childElements(element: Element, name: string): Element[] {
  return Array.from(element.children).filter((child) => localName(child) === name);
}

function firstDescendant(element: Element | undefined, name: string): Element | undefined {
  if (!element) return undefined;
  return Array.from(element.getElementsByTagName("*")).find(
    (child) => localName(child) === name,
  );
}

function attr(element: Element | undefined, name: string): string | undefined {
  if (!element) return undefined;
  return (
    element.getAttribute(`w:${name}`) ||
    element.getAttribute(name) ||
    undefined
  );
}

function normalizeHexColor(value: string | undefined): string | undefined {
  if (!value || value.toLowerCase() === "auto") return undefined;
  const hex = value.replace(/^#/, "").trim();
  return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex}` : undefined;
}

function twipsToPt(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed / 20 : undefined;
}

function twipsToCss(value: string | undefined): string | undefined {
  const pt = twipsToPt(value);
  return pt == null ? undefined : `${Number(pt.toFixed(2))}pt`;
}

function appendCss(parts: string[], prop: string, value: string | undefined): void {
  if (value) parts.push(`${prop}: ${value}`);
}

function runText(run: Element): string {
  let text = "";
  Array.from(run.childNodes).forEach((node) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    switch (localName(element)) {
      case "t":
        text += element.textContent ?? "";
        break;
      case "tab":
        text += "\t";
        break;
      case "br":
      case "cr":
        text += "\n";
        break;
      default:
        break;
    }
  });
  return text;
}

function extractRunStyle(run: Element): RunStyle {
  const runProps = childElements(run, "rPr")[0];
  const color = normalizeHexColor(attr(firstDescendant(runProps, "color"), "val"));
  const highlight = attr(firstDescendant(runProps, "highlight"), "val");
  const shadingFill = normalizeHexColor(attr(firstDescendant(runProps, "shd"), "fill"));
  const backgroundColor = highlight
    ? HIGHLIGHT_COLORS[highlight] || normalizeHexColor(highlight)
    : shadingFill;
  return { color, backgroundColor };
}

function extractStyledChars(documentXml: string): StyledChar[] {
  if (typeof DOMParser === "undefined") return [];
  const xml = new DOMParser().parseFromString(documentXml, "application/xml");
  const runs = Array.from(xml.getElementsByTagName("*")).filter(
    (element) => localName(element) === "r",
  );

  const chars: StyledChar[] = [];
  runs.forEach((run) => {
    const text = runText(run);
    if (!text) return;
    const style = extractRunStyle(run);
    for (const char of text) {
      chars.push({ char, ...style });
    }
  });
  return chars;
}

function paragraphText(paragraph: Element): string {
  return childElements(paragraph, "r").map(runText).join("");
}

function extractParagraphStyle(paragraph: Element): string {
  const pPr = childElements(paragraph, "pPr")[0];
  if (!pPr) return "";

  const parts: string[] = [];
  const align = attr(firstDescendant(pPr, "jc"), "val");
  if (["left", "center", "right", "both", "justify"].includes(align ?? "")) {
    parts.push(`text-align: ${align === "both" ? "justify" : align}`);
  }

  const ind = firstDescendant(pPr, "ind");
  appendCss(parts, "margin-left", twipsToCss(attr(ind, "left")));
  appendCss(parts, "margin-right", twipsToCss(attr(ind, "right")));
  appendCss(parts, "text-indent", twipsToCss(attr(ind, "firstLine")));
  const hanging = twipsToPt(attr(ind, "hanging"));
  if (hanging != null) parts.push(`text-indent: -${Number(hanging.toFixed(2))}pt`);

  const spacing = firstDescendant(pPr, "spacing");
  appendCss(parts, "margin-top", twipsToCss(attr(spacing, "before")));
  appendCss(parts, "margin-bottom", twipsToCss(attr(spacing, "after")));
  const line = attr(spacing, "line");
  const lineRule = attr(spacing, "lineRule");
  if (line) {
    const parsed = Number.parseFloat(line);
    if (Number.isFinite(parsed)) {
      parts.push(
        lineRule === "auto" || !lineRule
          ? `line-height: ${Number((parsed / 240).toFixed(3))}`
          : `line-height: ${Number((parsed / 20).toFixed(2))}pt`,
      );
    }
  }

  return parts.join("; ");
}

function extractParagraphStyles(documentXml: string): ParagraphStyle[] {
  if (typeof DOMParser === "undefined") return [];
  const xml = new DOMParser().parseFromString(documentXml, "application/xml");
  return Array.from(xml.getElementsByTagName("*"))
    .filter((element) => localName(element) === "p")
    .map((paragraph) => ({
      text: paragraphText(paragraph).replace(/\s+/g, " ").trim(),
      style: extractParagraphStyle(paragraph),
    }))
    .filter((paragraph) => paragraph.text && paragraph.style);
}

function extractTableStyles(documentXml: string): TableStyle[] {
  if (typeof DOMParser === "undefined") return [];
  const xml = new DOMParser().parseFromString(documentXml, "application/xml");
  return Array.from(xml.getElementsByTagName("*"))
    .filter((element) => localName(element) === "tbl")
    .map((table) => {
      const grid = firstDescendant(table, "tblGrid");
      const widths = grid
        ? childElements(grid, "gridCol")
            .map((col) => twipsToPt(attr(col, "w")))
            .filter((width): width is number => width != null && width > 0)
        : [];
      const total = widths.reduce((sum, width) => sum + width, 0);
      return {
        columnWidths:
          total > 0
            ? widths.map((width) => `${Number(((width / total) * 100).toFixed(2))}%`)
            : [],
      };
    })
    .filter((table) => table.columnWidths.length > 0);
}

function isWhitespace(char: string): boolean {
  return /\s/.test(char);
}

function sameStyle(a?: RunStyle, b?: RunStyle): boolean {
  return a?.color === b?.color && a?.backgroundColor === b?.backgroundColor;
}

function styleToCss(style: RunStyle): string {
  return [
    style.color ? `color: ${style.color}` : "",
    style.backgroundColor ? `background-color: ${style.backgroundColor}` : "",
  ]
    .filter(Boolean)
    .join("; ");
}

function applyStylesToTextNode(
  textNode: Text,
  styledChars: StyledChar[],
  cursor: { value: number },
): void {
  const text = textNode.nodeValue ?? "";
  if (!text.trim()) return;

  const fragment = document.createDocumentFragment();
  let buffer = "";
  let bufferStyle: RunStyle | undefined;

  const flush = () => {
    if (!buffer) return;
    if (bufferStyle?.color || bufferStyle?.backgroundColor) {
      const span = document.createElement("span");
      span.setAttribute("style", styleToCss(bufferStyle));
      span.textContent = buffer;
      fragment.appendChild(span);
    } else {
      fragment.appendChild(document.createTextNode(buffer));
    }
    buffer = "";
    bufferStyle = undefined;
  };

  for (const char of text) {
    while (
      cursor.value < styledChars.length &&
      isWhitespace(styledChars[cursor.value].char) &&
      !isWhitespace(char)
    ) {
      cursor.value += 1;
    }

    let matchIndex = cursor.value;
    if (cursor.value < styledChars.length) {
      const current = styledChars[cursor.value].char;
      if (current !== char && !(isWhitespace(current) && isWhitespace(char))) {
        const found = styledChars
          .slice(cursor.value, cursor.value + 24)
          .findIndex((item) => item.char === char || (isWhitespace(item.char) && isWhitespace(char)));
        if (found >= 0) matchIndex = cursor.value + found;
      }
    }

    const matched = styledChars[matchIndex];
    const nextStyle = matched
      ? { color: matched.color, backgroundColor: matched.backgroundColor }
      : undefined;
    cursor.value = matched ? matchIndex + 1 : cursor.value;

    if (!sameStyle(bufferStyle, nextStyle)) {
      flush();
      bufferStyle = nextStyle;
    }
    buffer += char;
  }

  flush();
  textNode.replaceWith(fragment);
}

function applyStyledCharsToHtml(html: string, styledChars: StyledChar[]): string {
  if (!html || styledChars.length === 0 || typeof document === "undefined") return html;
  const wrapper = document.createElement("div");
  wrapper.innerHTML = html;

  const walker = document.createTreeWalker(wrapper, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text);

  const cursor = { value: 0 };
  textNodes.forEach((node) => applyStylesToTextNode(node, styledChars, cursor));
  return wrapper.innerHTML;
}

function mergeInlineStyle(element: HTMLElement, style: string): void {
  const current = element.getAttribute("style")?.trim().replace(/;+\s*$/, "");
  element.setAttribute("style", current ? `${current}; ${style}` : style);
}

function applyParagraphStylesToHtml(wrapper: HTMLElement, styles: ParagraphStyle[]): void {
  if (styles.length === 0) return;
  const paragraphs = Array.from(wrapper.querySelectorAll<HTMLElement>("p, li"));
  let cursor = 0;

  paragraphs.forEach((paragraph) => {
    const text = (paragraph.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!text) return;

    const found = styles
      .slice(cursor, cursor + 32)
      .findIndex((candidate) => candidate.text === text || candidate.text.includes(text) || text.includes(candidate.text));
    if (found < 0) return;

    const matchIndex = cursor + found;
    mergeInlineStyle(paragraph, styles[matchIndex].style);
    cursor = matchIndex + 1;
  });
}

function applyTableStylesToHtml(wrapper: HTMLElement, styles: TableStyle[]): void {
  if (styles.length === 0) return;
  const tables = Array.from(wrapper.querySelectorAll<HTMLTableElement>("table"));
  tables.forEach((table, index) => {
    const tableStyle = styles[index];
    if (!tableStyle?.columnWidths.length) return;
    let colgroup = table.querySelector("colgroup");
    if (!colgroup) {
      colgroup = document.createElement("colgroup");
      table.insertBefore(colgroup, table.firstChild);
    }
    colgroup.innerHTML = tableStyle.columnWidths
      .map((width) => `<col style="width:${width}" />`)
      .join("");
    table.querySelectorAll("tr").forEach((row) => {
      const cells = Array.from(row.querySelectorAll<HTMLElement>(":scope > td, :scope > th"));
      cells.forEach((cell, cellIndex) => {
        const width = tableStyle.columnWidths[cellIndex];
        if (!width) return;
        mergeInlineStyle(cell, `width: ${width}`);
      });
    });
  });
}

export async function applyDocxRunStylesToHtml(
  html: string,
  arrayBuffer: ArrayBuffer,
): Promise<string> {
  try {
    const zip = await JSZip.loadAsync(arrayBuffer);
    const documentXml = await zip.file("word/document.xml")?.async("text");
    if (!documentXml) return html;
    const styledChars = extractStyledChars(documentXml);
    const paragraphStyles = extractParagraphStyles(documentXml);
    const tableStyles = extractTableStyles(documentXml);
    const withRunStyles = applyStyledCharsToHtml(html, styledChars);
    const wrapper = document.createElement("div");
    wrapper.innerHTML = withRunStyles;
    applyParagraphStylesToHtml(wrapper, paragraphStyles);
    applyTableStylesToHtml(wrapper, tableStyles);
    return wrapper.innerHTML;
  } catch (error) {
    console.warn("DOCX style extraction failed:", error);
    return html;
  }
}
