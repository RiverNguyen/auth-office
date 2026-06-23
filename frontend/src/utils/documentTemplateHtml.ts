/**
 * Chuẩn hóa HTML biểu mẫu Word (mammoth) + ngắt trang PDF + bố cục văn bản hành chính VN.
 * Dùng inline style (text-align) để Quill 1.x giữ được khi load vào editor.
 */

export function normalizePageBreaksForPdf(
  html: string | undefined | null,
): string {
  const input = html ?? "";
  if (!input) return "";

  let s = input;
  s = s.replace(
    /<div[^>]*page-break-after\s*:\s*always[^>]*>\s*<\/div>/gi,
    '<br class="pdf-page-break" style="page-break-after: always;" />',
  );
  s = s.replace(
    /<p[^>]*page-break-after\s*:\s*always[^>]*>\s*<\/p>/gi,
    '<br class="pdf-page-break" style="page-break-after: always;" />',
  );
  s = s.replace(
    /<hr[^>]*page-break-after\s*:\s*always[^>]*\/?>/gi,
    '<br class="pdf-page-break" style="page-break-after: always;" />',
  );
  s = s.replace(
    /<br[^>]*style="[^"]*page-break-after\s*:\s*always[^"]*"[^>]*\/?>/gi,
    '<br class="pdf-page-break" style="page-break-after: always;" />',
  );
  return s;
}

function plainText(el: Element): string {
  return (el.textContent ?? "").replace(/\s+/g, " ").trim();
}

function plainTextFromHtmlFragment(fragment: string): string {
  if (typeof document === "undefined")
    return fragment
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const temp = document.createElement("div");
  temp.innerHTML = fragment;
  return plainText(temp);
}

function mergeTextAlign(
  existing: string | undefined | null,
  align: "left" | "center" | "right",
): string {
  let s = (existing ?? "").replace(/text-align\s*:\s*[^;]+;?/gi, "").trim();
  const add = `text-align:${align}`;
  if (!s) return add;
  s = s.replace(/;+\s*$/, "");
  return `${s}; ${add}`;
}

const HEADER_RE =
  /cộng\s*hòa|chxhcn|xã\s*hội\s*chủ\s*nghĩa|socialist\s*republic|việt\s*nam|độc\s*lập|hạnh\s*phúc|tự\s*do|độc\s*lập\s*[-–]\s*tự\s*do|independence/gi;
const HEADER_EXTRA_RE = /quốc\s*hiệu|quốc\s*ngữ/gi;

/** Ngày tháng năm - các dạng phổ biến: "15 tháng 4 năm 2026", "Ngày 15 tháng 4 năm 2026", "15/4/2026", "15-4-2026", etc. */
const DATE_PATTERN_RE =
  /(?:ngày\s+)?\d{1,2}(\s*(?:tháng|\/|-|\.)\s*\d{1,2}(\s*(?:năm|\/|-|\.)\s*\d{4})?|\s*(?:\/|-|\.)\s*\d{1,2}\s*(?:\/|-|\.)\s*\d{2,4})/i;
const DATE_PLACEHOLDER_RE = /\bngày\b[^\n]{0,32}\btháng\b[^\n]{0,24}\bnăm\b/i;

function looksLikeDate(text: string): boolean {
  const t = text.trim();
  if (t.length > 85 || t.length < 6) return false;
  // Match: "15 tháng 4 năm 2026", "Ngày 15 tháng 4 năm 2026", "15/4/2026", "15-04-2026"
  if (DATE_PATTERN_RE.test(t)) return true;

  // Support common template placeholders: "..., ngày ... tháng ... năm ..."
  if (DATE_PLACEHOLDER_RE.test(t)) {
    return /\.{2,}|…|_{2,}|\d{1,2}/.test(t);
  }

  return false;
}

/** Tách địa danh trước cụm "ngày … tháng … năm …" (vd. "Hà Nội, ngày 2 tháng 6 năm 2026"). */
function extractLocationFromDateLine(text: string): string | undefined {
  const m = /^([^,]{1,48}),\s*ngày\b/i.exec(text.trim());
  return m?.[1]?.trim() || undefined;
}

/** Dòng địa điểm, thời gian chuẩn công văn VN. */
export function formatVietnameseDocumentDateLine(
  referenceDate: Date,
  location?: string,
): string {
  const day = referenceDate.getDate();
  const month = referenceDate.getMonth() + 1;
  const year = referenceDate.getFullYear();
  const datePart = `ngày ${day} tháng ${month} năm ${year}`;
  const loc = location?.trim();
  if (loc) return `${loc}, ${datePart}`;
  const capped = datePart.charAt(0).toUpperCase() + datePart.slice(1);
  return capped;
}

function readInlineTextAlign(
  el: HTMLElement,
): "left" | "center" | "right" | null {
  const own = (el.getAttribute("style") ?? "").match(
    /text-align\s*:\s*(left|center|right)/i,
  );
  if (own?.[1]) return own[1].toLowerCase() as "left" | "center" | "right";

  const parent = el.parentElement?.closest("td, th") as HTMLElement | null;
  if (!parent) return null;
  const inherited = (parent.getAttribute("style") ?? "").match(
    /text-align\s*:\s*(left|center|right)/i,
  );
  return inherited?.[1]
    ? (inherited[1].toLowerCase() as "left" | "center" | "right")
    : null;
}

/** Thu thập mọi ô chứa placeholder/ngày — không giới hạn số lượng, tránh điền trùng cha/con. */
function collectDateElements(wrapper: HTMLElement): HTMLElement[] {
  const found: HTMLElement[] = [];
  const seen = new Set<HTMLElement>();

  const add = (el: HTMLElement) => {
    if (seen.has(el)) return;
    if (el.getAttribute("data-vn-layout") === "sig-table") return;
    seen.add(el);
    found.push(el);
  };

  wrapper
    .querySelectorAll<HTMLElement>('[data-vn-layout="date"]')
    .forEach(add);

  const scanElement = (el: HTMLElement) => {
    if (el.getAttribute("data-vn-layout") === "date") return;

    const innerDatePs = Array.from(el.querySelectorAll(":scope > p")).filter(
      (p) => looksLikeDate(plainText(p)),
    );
    if (innerDatePs.length > 0) {
      innerDatePs.forEach((p) => add(p as HTMLElement));
      return;
    }

    if (el.tagName === "TD" || el.tagName === "TH" || /<br/i.test(el.innerHTML)) {
      const hasDateLine = el.innerHTML
        .split(/<br\s*\/?>/gi)
        .some((segment) => looksLikeDate(stripHtmlKeepSpacing(segment)));
      if (hasDateLine) {
        add(el);
        return;
      }
    }

    if (looksLikeDate(plainText(el))) {
      add(el);
    }
  };

  for (const el of Array.from(
    wrapper.querySelectorAll<HTMLElement>("p, td, th, li"),
  )) {
    if (Array.from(el.querySelectorAll("p, td, th, li")).some(
      (child) =>
        child !== el &&
        el.contains(child) &&
        (child.getAttribute("data-vn-layout") === "date" ||
          looksLikeDate(plainText(child))),
    )) {
      continue;
    }
    scanElement(el);
  }

  return found.filter(
    (el) => !found.some((other) => other !== el && el.contains(other)),
  );
}

function replaceDateLineInElement(
  el: HTMLElement,
  newText: string,
): boolean {
  const innerPs = Array.from(el.querySelectorAll(":scope > p"));
  if (innerPs.length > 0) {
    let replaced = false;
    innerPs.forEach((p) => {
      if (!looksLikeDate(plainText(p))) return;
      p.textContent = newText;
      p.setAttribute("data-vn-layout", "date");
      replaced = true;
    });
    return replaced;
  }

  if (!/<br/i.test(el.innerHTML)) {
    return false;
  }

  const parts = el.innerHTML.split(/(<br\s*\/?>)/gi);
  let replaced = false;
  const rebuilt = parts
    .map((part) => {
      if (/^<br/i.test(part)) return part;
      const text = stripHtmlKeepSpacing(part);
      if (!replaced && looksLikeDate(text)) {
        replaced = true;
        return escapeHtml(newText);
      }
      return part;
    })
    .join("");

  if (replaced) {
    el.innerHTML = rebuilt;
  }
  return replaced;
}

function resolveDateSourceText(el: HTMLElement): string {
  const innerDateP = Array.from(el.querySelectorAll(":scope > p")).find((p) =>
    looksLikeDate(plainText(p)),
  );
  if (innerDateP) return plainText(innerDateP);

  if (/<br/i.test(el.innerHTML)) {
    const segment = el.innerHTML
      .split(/<br\s*\/?>/gi)
      .map((part) => stripHtmlKeepSpacing(part))
      .find((text) => looksLikeDate(text));
    if (segment) return segment;
  }

  return plainText(el);
}

function fillDateElement(el: HTMLElement, referenceDate: Date): void {
  const dateSourceText = resolveDateSourceText(el);
  const location = extractLocationFromDateLine(dateSourceText);
  const newText = formatVietnameseDocumentDateLine(referenceDate, location);
  const preservedAlign = readInlineTextAlign(el);

  const hasMultipleLines =
    el.tagName === "TD" ||
    el.tagName === "TH" ||
    /<br/i.test(el.innerHTML) ||
    el.querySelectorAll(":scope > p").length > 1;

  if (hasMultipleLines && replaceDateLineInElement(el, newText)) {
    if (!el.getAttribute("data-vn-layout")) {
      el.setAttribute("data-vn-layout", "date");
    }
    return;
  }

  if (!looksLikeDate(plainText(el)) && !looksLikeDate(dateSourceText)) return;

  el.textContent = newText;
  el.setAttribute("data-vn-layout", "date");

  if (preservedAlign) {
    el.setAttribute(
      "style",
      mergeTextAlign(el.getAttribute("style"), preservedAlign),
    );
  }
}

/**
 * Điền ngày hiện tại vào dòng địa điểm/thời gian khi nạp biểu mẫu soạn văn bản.
 * Giữ địa danh trong mẫu; giữ nguyên căn lề (center/right) của biểu mẫu gốc.
 */
export function fillTemplateCurrentDate(
  html: string | undefined | null,
  referenceDate: Date = new Date(),
): string {
  const input = (html ?? "").toString();
  if (!input || typeof document === "undefined") return input;

  const wrapper = document.createElement("div");
  wrapper.innerHTML = input;

  collectDateElements(wrapper).forEach((el) =>
    fillDateElement(el, referenceDate),
  );

  return wrapper.innerHTML;
}

function isHeaderLine(text: string): boolean {
  const t = text.trim();
  if (t.length > 220) return false;
  return HEADER_RE.test(t) || HEADER_EXTRA_RE.test(t);
}

function uppercaseRatio(text: string): number {
  const letters = text.replace(/[^a-zA-ZÀ-ỹ]/g, "");
  if (letters.length < 6) return 0;
  const up = text.replace(
    /[^A-ZÀÁẠẢÃÂẤẦẬẨẪĂẮẰẶẲẴĐÊẾỀỆỂỄÔỐỒỘỔỖƠỚỜỢỞỠƯỨỪỰỬỮ]/g,
    "",
  );
  return up.length / letters.length;
}

/** Tiêu đề văn bản hành chính thường gặp (Word → HTML). */
function looksLikeDocumentTitle(text: string): boolean {
  const t = text.trim();
  if (t.length > 280 || t.length < 4) return false;
  if (
    /BẢN\s+|TỜ\s+TRÌNH|TƯỜNG\s+TRÌNH|TRÌNH\s+BÁY|BIÊN\s+BẢN|CÔNG\s+VĂN|BÁO\s+CÁO|GIẤY\s+ĐỀ\s+NGHỊ|QUYẾT\s+ĐỊNH|THÔNG\s+BÁO|HỢP\s+ĐỒNG|ĐƠN\s+XIN|ĐỀ\s+NGHỊ/giu.test(
      t,
    )
  ) {
    return true;
  }
  return uppercaseRatio(t) >= 0.36;
}

function isDecorativeTitleLine(text: string): boolean {
  const s = text.trim();
  if (!s) return true;
  if (s.length <= 80 && /^[_\-\u2013\u2014\u2015·\.\s]+$/.test(s)) return true;
  return false;
}

function isTitleLine(text: string, el: Element): boolean {
  if (text.length > 300 || text.length < 4) return false;
  if (looksLikeDocumentTitle(text)) return true;
  if (uppercaseRatio(text) > 0.42) return true;
  const sb = el.querySelector("strong, b");
  if (sb) {
    const inner = plainText(sb);
    if (looksLikeDocumentTitle(inner)) return true;
    if (inner.length >= 6 && uppercaseRatio(inner) > 0.55) return true;
  }
  return false;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stripHtmlKeepSpacing(fragment: string): string {
  return fragment
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/\u00A0/g, " ")
    .trim();
}

function splitLikelyTwoColumnSignatureLine(
  lineHtml: string,
): [string, string] | null {
  const raw = stripHtmlKeepSpacing(lineHtml);
  if (!raw) return null;

  const compact = raw.replace(/\s+/g, " ").trim();
  if (!compact) return null;

  // e.g. "(Ký, ghi rõ họ tên)(Ký, ghi rõ họ tên)"
  const noteMatches = compact.match(/\([^()]{2,}\)/g);
  if (noteMatches && noteMatches.length >= 2) {
    return [noteMatches[0], noteMatches.slice(1).join(" ")];
  }

  // e.g. "Chữ ký học sinh  Chữ ký phụ huynh"
  const byGap = raw
    .split(/\s{2,}|\t+/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (byGap.length >= 2) {
    return [byGap[0], byGap.slice(1).join(" ")];
  }

  // Split at second repeated heading keyword
  const lower = compact.toLowerCase();
  const repeatedKeys = ["chữ ký", "người ký", "xác nhận", "đại diện"];
  for (const key of repeatedKeys) {
    const first = lower.indexOf(key);
    if (first < 0) continue;
    const second = lower.indexOf(key, first + key.length);
    if (second > 0) {
      const left = compact.slice(0, second).trim();
      const right = compact.slice(second).trim();
      if (left && right) return [left, right];
    }
  }

  // Fallback for common pair labels
  for (const marker of [
    "phụ huynh",
    "giáo viên chủ nhiệm",
    "người duyệt",
    "người nhận",
  ]) {
    const pos = lower.indexOf(marker);
    if (pos > 8 && pos < compact.length - 4) {
      const left = compact.slice(0, pos).trim();
      const right = compact.slice(pos).trim();
      if (left && right) return [left, right];
    }
  }

  return null;
}

function tryBuildTwoColumnSignatureFromParagraphs(
  paragraphs: HTMLElement[],
): string[] | null {
  if (paragraphs.length < 2) return null;

  const left: string[] = [];
  const right: string[] = [];

  for (const p of paragraphs) {
    const split = splitLikelyTwoColumnSignatureLine(p.innerHTML);
    if (!split) return null;
    if (split[0]) left.push(escapeHtml(split[0]));
    if (split[1]) right.push(escapeHtml(split[1]));
  }

  if (left.length === 0 || right.length === 0) return null;

  const signal = `${left.join(" ")} ${right.join(" ")}`;
  const hasSignatureSignal =
    /chữ\s*ký|người\s*ký|ký\s*tên|ghi\s*rõ\s*họ\s*tên|xác\s*nhận|đại\s*diện|phụ\s*huynh/i.test(
      signal,
    );
  if (!hasSignatureSignal) return null;

  return [left.join("<br />"), right.join("<br />")];
}

function isSignatureParagraph(text: string): boolean {
  const t = text.toLowerCase();
  return (
    /ký\s*tên|chữ\s*ký|người\s*ký|k\.\s*t\.|tm\.|thay\s*mặt|ủy\s*quyền|đại\s*diện|giám\s*đốc|phó\s*giám\s*đốc|trưởng\s*phòng|chủ\s*tịch/i.test(
      t,
    ) ||
    /\.{3,}/.test(text) ||
    /_{3,}/.test(text)
  );
}

function isLikelySignatureHeading(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (t.length > 140) return false;
  if (
    /xác\s*nhận|chữ\s*ký|người\s*lập\s*đơn|người\s*khai|người\s*duyệt|người\s*ký|người\s*nhận|người\s*làm\s*chứng|đại\s*diện|giám\s*đốc|trưởng\s*phòng|kế\s*toán|thủ\s*trưởng|bên\s*a|bên\s*b/i.test(
      t,
    )
  )
    return true;
  return uppercaseRatio(t) >= 0.55;
}

function isLikelySignatureNote(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (t.length > 220) return false;
  if (/^\(.*\)$/.test(t)) return true;
  return /ký|ghi\s*rõ\s*họ\s*tên|chữ\s*ký|dấu|xác\s*nhận|chứng\s*nhận|chức\s*vụ/i.test(
    t,
  );
}

function isLikelySignatureTail(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 260) return false;
  if (/^[_\-.\s]{3,}$/.test(t)) return true;
  return (
    isSignatureParagraph(t) ||
    isLikelySignatureHeading(t) ||
    isLikelySignatureNote(t)
  );
}

function alreadyMergedDoubleSig(p: Element): boolean {
  if (
    p.getAttribute("data-vn-layout") === "sig-double" ||
    p.getAttribute("data-vn-layout") === "sig-triple"
  )
    return true;
  const spans = p.querySelectorAll('span[style*="47%"], span[style*="46%"]');
  return spans.length >= 2;
}

function buildSignatureColumns(cells: string[]): string {
  if (cells.length === 3) {
    // Borderless table for 3 signatures (for display only)
    return `<table style="width:100%;border-collapse:collapse;margin-top:12px" border="0" data-vn-layout="sig-table"><tbody><tr><td style="width:33%;text-align:center;border:none;padding:8px 4px;vertical-align:top">${cells[0]}</td><td style="width:33%;text-align:center;border:none;padding:8px 4px;vertical-align:top">${cells[1]}</td><td style="width:33%;text-align:center;border:none;padding:8px 4px;vertical-align:top">${cells[2]}</td></tr></tbody></table>`;
  }
  if (cells.length === 2) {
    // Borderless table for 2 signatures (for display only)
    return `<table style="width:100%;border-collapse:collapse;margin-top:12px" border="0" data-vn-layout="sig-table"><tbody><tr><td style="width:50%;text-align:center;border:none;padding:8px 4px;vertical-align:top">${cells[0]}</td><td style="width:50%;text-align:center;border:none;padding:8px 4px;vertical-align:top">${cells[1]}</td></tr></tbody></table>`;
  }
  // Single column (right-aligned)
  return `<p style="text-align:right;margin-top:12px">${cells[0]}</p>`;
}

function tableLooksLikeSignature(table: HTMLTableElement): boolean {
  const txt = plainText(table).toLowerCase();
  if (!txt) return false;
  return /chữ\s*ký|người\s*ký|ký\s*tên|ghi\s*rõ\s*họ\s*tên|đại\s*diện|phụ\s*huynh|học\s*sinh|xác\s*nhận/i.test(
    txt,
  );
}

function getCellLinesForEditor(cell?: HTMLElement | null): string[] {
  if (!cell) return [];
  const raw = (cell.innerText ?? cell.textContent ?? "")
    .replace(/\u00A0/g, " ")
    .replace(/\r/g, "\n");
  const lines = raw
    .split(/\n+/)
    .map((x) => x.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (lines.length > 0) return lines;
  const fallback = plainText(cell);
  return fallback ? [fallback] : [];
}

function rebuildSignatureTableForEditor(
  matrix: string[][][],
  maxCols: number,
): string {
  const widths = Array.from(
    { length: maxCols },
    () => `${(100 / maxCols).toFixed(2)}%`,
  );
  const rowsHtml = matrix
    .map((row) => {
      const tds = Array.from({ length: maxCols }, (_, colIdx) => {
        const htmlLines = (row[colIdx] ?? []).map((line) => escapeHtml(line));
        const content =
          htmlLines.length > 0 ? htmlLines.join("<br />") : "&nbsp;";
        return `<td style="width:${widths[colIdx]};text-align:center;vertical-align:top;border:none;padding:8px 4px">${content}</td>`;
      }).join("");
      return `<tr>${tds}</tr>`;
    })
    .join("");

  return `<table data-vn-layout="sig-table" class="vn-signature-table table-border-none" style="width:100%;border-collapse:collapse;margin-top:12px" border="0"><tbody>${rowsHtml}</tbody></table>`;
}

export function buildSignaturePlaceholderHtml(columnCount: 2 | 3 = 2): string {
  const count = columnCount === 3 ? 3 : 2;
  const titles =
    count === 3
      ? ["Đặt chữ ký", "Đặt chữ ký", "Đặt chữ ký"]
      : ["Đặt chữ ký", "Đặt chữ ký"];

  const cells = titles
    .map((title) => {
      return `
            <td style="width:${(100 / count).toFixed(2)}%;text-align:center;vertical-align:top;border:none;padding:8px 4px">
                <div style="min-height:120px;display:flex;flex-direction:column;justify-content:space-between;align-items:center;gap:12px;padding:12px 8px;border:1px dashed #94a3b8;border-radius:12px;background:rgba(148,163,184,0.04)">
                    <div style="font-size:13px;font-weight:800;color:#475569;letter-spacing:0.02em">${escapeHtml(title)}</div>
                    <div style="width:100%;min-height:62px;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:12px;line-height:1.45;text-align:center">
                        Ký, ghi rõ họ tên
                    </div>
                </div>
            </td>`;
    })
    .join("");

  return `<table data-vn-layout="sig-table" class="vn-signature-table table-border-none" data-signature-placeholder="1" style="width:100%;border-collapse:collapse;margin-top:18px" border="0"><tbody><tr>${cells}</tr></tbody></table>`;
}

function tableLooksLikeOrgNationalHeader(table: HTMLTableElement): boolean {
  const txt = plainText(table).toLowerCase();
  if (!txt) return false;
  const hasNational =
    /cộng\s*hòa|độc\s*lập|hạnh\s*phúc|tự\s*do|việt\s*nam/.test(txt);
  const hasOrg =
    /tên\s*cơ\s*quan|số\s*:|ubnd|hđnd|công\s*ty|trường|phòng|ban|viện/.test(
      txt,
    );
  return hasNational && hasOrg;
}

const NATIONAL_VIETNAM_ONLY_RE = /^việt\s*nam\.?$/i;

/** Word hay tách "CỘNG HÒA XÃ HỘI CHỦ NGHĨA" và "VIỆT NAM" thành 2 dòng — gộp lại. */
function mergeSplitQuocHieuLines(lines: string[]): string[] {
  const filtered = lines.map((l) => l.trim()).filter(Boolean);
  if (filtered.length < 2) return filtered;

  for (let i = 0; i < filtered.length - 1; i++) {
    const a = filtered[i];
    const b = filtered[i + 1];
    if (
      /cộng\s*hòa/i.test(a) &&
      !/việt\s*nam/i.test(a) &&
      NATIONAL_VIETNAM_ONLY_RE.test(b)
    ) {
      const merged = [...filtered];
      merged.splice(i, 2, `${a} ${b}`.replace(/\s+/g, " ").trim());
      return merged;
    }
  }
  return filtered;
}

function extractLinesFromCell(cell: HTMLElement): string[] {
  const ps = Array.from(cell.querySelectorAll(":scope > p"));
  if (ps.length > 0) {
    return ps.map((p) => plainText(p)).filter(Boolean);
  }
  if (/<br/i.test(cell.innerHTML)) {
    return cell.innerHTML
      .split(/<br\s*\/?>/gi)
      .map((part) => stripHtmlKeepSpacing(part))
      .filter(Boolean);
  }
  const text = plainText(cell);
  return text ? [text] : [];
}

function writeLinesToCell(cell: HTMLElement, lines: string[]): void {
  const ps = Array.from(cell.querySelectorAll(":scope > p"));
  if (ps.length > 0) {
    lines.forEach((line, idx) => {
      if (idx < ps.length) {
        (ps[idx] as HTMLElement).textContent = line;
      } else {
        const p = document.createElement("p");
        p.textContent = line;
        cell.appendChild(p);
      }
    });
    for (let i = lines.length; i < ps.length; i++) {
      ps[i].remove();
    }
    return;
  }
  cell.innerHTML = lines.map((line) => escapeHtml(line)).join("<br />");
}

function mergeQuocHieuInNationalHeaderCell(cell: HTMLElement): void {
  const lines = extractLinesFromCell(cell);
  const merged = mergeSplitQuocHieuLines(lines);
  if (merged.length >= lines.length) return;
  writeLinesToCell(cell, merged);
}

function stripLegacyOrgNationalForcedWidths(table: HTMLTableElement): void {
  if (table.getAttribute("data-vn-layout") !== "org-national") return;

  const cols = Array.from(table.querySelectorAll("col")) as HTMLElement[];
  const hasLegacyColWidths =
    cols.length >= 2 &&
    /width\s*:\s*32%/i.test(cols[0].getAttribute("style") ?? "") &&
    /width\s*:\s*68%/i.test(cols[1].getAttribute("style") ?? "");
  if (hasLegacyColWidths) {
    table.querySelector("colgroup")?.remove();
  }

  table.querySelectorAll("tr").forEach((row) => {
    const cells = Array.from(
      row.querySelectorAll(":scope > td, :scope > th"),
    ) as HTMLElement[];
    const firstStyle = cells[0]?.getAttribute("style") ?? "";
    const secondStyle = cells[1]?.getAttribute("style") ?? "";
    if (!/width\s*:\s*32%/i.test(firstStyle) || !/width\s*:\s*68%/i.test(secondStyle)) {
      return;
    }

    cells.slice(0, 2).forEach((cell) => {
      const cleaned = (cell.getAttribute("style") ?? "")
        .replace(/\bwidth\s*:\s*(?:32|68)%;?/gi, "")
        .replace(/;+\s*$/, "")
        .trim();
      if (cleaned) cell.setAttribute("style", cleaned);
      else cell.removeAttribute("style");
    });
  });
}

function markOrgNationalTable(table: HTMLTableElement): void {
  table.setAttribute("data-vn-layout", "org-national");
  table.classList.add("vn-org-national-table");
}

function normalizeOrgNationalTable(table: HTMLTableElement): void {
  if (
    table.getAttribute("data-vn-layout") !== "org-national" &&
    !tableLooksLikeOrgNationalHeader(table)
  ) {
    return;
  }

  markOrgNationalTable(table);
  stripLegacyOrgNationalForcedWidths(table);

  const firstRow = table.querySelector("tr");
  if (!firstRow) return;
  const cells = Array.from(
    firstRow.querySelectorAll(":scope > td, :scope > th"),
  );
  const nationalCell = cells[cells.length - 1] as HTMLElement | undefined;
  if (nationalCell) {
    mergeQuocHieuInNationalHeaderCell(nationalCell);
  }
}

/** Chuẩn hóa bảng quốc hiệu / tên cơ quan — gộp quốc hiệu 1 dòng, mở rộng cột phải. */
export function normalizeOrgNationalHeaderHtml(html: string): string {
  if (!html || typeof document === "undefined") return html || "";

  const wrapper = document.createElement("div");
  wrapper.innerHTML = html;
  wrapper
    .querySelectorAll("table")
    .forEach((table) => normalizeOrgNationalTable(table as HTMLTableElement));
  return wrapper.innerHTML;
}

function normalizeTablesForEditor(html: string): string {
  if (!html || typeof html !== "string") return html || "";
  if (typeof document === "undefined") return html;

  const wrapper = document.createElement("div");
  wrapper.innerHTML = html;

  const tables = Array.from(
    wrapper.querySelectorAll("table"),
  ) as HTMLTableElement[];
  tables.forEach((table) => {
    const rows = Array.from(table.querySelectorAll("tr"));
    const matrix = rows.map((row) => {
      const cells = Array.from(row.querySelectorAll("td,th")) as HTMLElement[];
      return cells.map((cell) => getCellLinesForEditor(cell));
    });
    const maxCols = matrix.reduce((acc, row) => Math.max(acc, row.length), 0);

    // Signature tables (2-3 columns) => keep row/column structure and normalize as borderless editor-safe table.
    if ((maxCols === 2 || maxCols === 3) && tableLooksLikeSignature(table)) {
      const temp = document.createElement("div");
      temp.innerHTML = rebuildSignatureTableForEditor(matrix, maxCols);
      const repl = temp.firstElementChild;
      if (repl) {
        table.replaceWith(repl);
        return;
      }
    }

    // Generic tables: rebuild into simple, consistent table HTML
    // to keep Word/Docs-like appearance while avoiding parser crashes.
    if (maxCols <= 0) {
      const fallback = escapeHtml(plainText(table)) || "Bang du lieu";
      const fragment = document.createElement("div");
      fragment.innerHTML = `<p>${fallback}</p>`;
      table.replaceWith(...Array.from(fragment.childNodes));
      return;
    }

    const isOrgNationalHeader =
      maxCols === 2 && tableLooksLikeOrgNationalHeader(table);
    const widths = Array.from(
      { length: maxCols },
      () => `${(100 / maxCols).toFixed(2)}%`,
    );

    const tableClass = isOrgNationalHeader
      ? "ql-table-border table-border-all vn-org-national-table"
      : "ql-table-border table-border-all vn-editor-table";

    const normalizedRows = matrix
      .map((row, rowIdx) => {
        const tds = Array.from({ length: maxCols }, (_, colIdx) => {
          let cellLines = row[colIdx] ?? [];
          if (isOrgNationalHeader && rowIdx === 0 && colIdx === maxCols - 1) {
            cellLines = mergeSplitQuocHieuLines(cellLines);
          }
          const htmlLines = cellLines.map((line) => escapeHtml(line));
          const content =
            htmlLines.length > 0 ? htmlLines.join("<br />") : "&nbsp;";

          let align: "left" | "center" | "right" = "left";
          if (isOrgNationalHeader) {
            align = rowIdx === 0 ? "center" : colIdx === 0 ? "left" : "right";
          }

          return `<td style="width:${widths[colIdx]};vertical-align:top;text-align:${align};padding:8px 10px">${content}</td>`;
        }).join("");
        return `<tr>${tds}</tr>`;
      })
      .join("");

    const colgroupHtml = "";
    const rebuilt = `<table class="${tableClass}"${isOrgNationalHeader ? ' data-vn-layout="org-national"' : ""} style="width:100%;border-collapse:collapse;margin:12px 0">${colgroupHtml}<tbody>${normalizedRows}</tbody></table>`;
    const temp = document.createElement("div");
    temp.innerHTML = rebuilt;
    const repl = temp.firstElementChild;
    if (repl) {
      table.replaceWith(repl);
    }
  });

  return wrapper.innerHTML;
}

function joinSignatureColumnBlocks(items: HTMLElement[]): string {
  return items.map((it) => `<div>${it.innerHTML}</div>`).join("");
}

function splitSignatureGroups(
  paragraphs: HTMLElement[],
  columnCount: 2 | 3,
): HTMLElement[][] {
  const headingIdx = paragraphs
    .map((p, idx) => ({ idx, text: plainText(p) }))
    .filter((x) => isLikelySignatureHeading(x.text))
    .map((x) => x.idx);

  if (columnCount === 2) {
    let splitAt =
      headingIdx.length >= 2 ? headingIdx[1] : Math.ceil(paragraphs.length / 2);
    splitAt = Math.max(1, Math.min(paragraphs.length - 1, splitAt));
    return [paragraphs.slice(0, splitAt), paragraphs.slice(splitAt)];
  }

  if (headingIdx.length >= 3) {
    const a = headingIdx[1];
    const b = headingIdx[2];
    if (a > 0 && b > a && b < paragraphs.length) {
      return [
        paragraphs.slice(0, a),
        paragraphs.slice(a, b),
        paragraphs.slice(b),
      ];
    }
  }

  const size = Math.ceil(paragraphs.length / 3);
  return [
    paragraphs.slice(0, size),
    paragraphs.slice(size, size * 2),
    paragraphs.slice(size * 2),
  ];
}

function splitSignatureLineGroups(
  lines: string[],
  columnCount: 2 | 3,
): string[][] {
  const headingIdx = lines
    .map((line, idx) => ({ idx, text: plainTextFromHtmlFragment(line) }))
    .filter((x) => isLikelySignatureHeading(x.text))
    .map((x) => x.idx);

  if (columnCount === 2) {
    let splitAt =
      headingIdx.length >= 2 ? headingIdx[1] : Math.ceil(lines.length / 2);
    splitAt = Math.max(1, Math.min(lines.length - 1, splitAt));
    return [lines.slice(0, splitAt), lines.slice(splitAt)];
  }

  if (headingIdx.length >= 3) {
    const a = headingIdx[1];
    const b = headingIdx[2];
    if (a > 0 && b > a && b < lines.length) {
      return [lines.slice(0, a), lines.slice(a, b), lines.slice(b)];
    }
  }

  const size = Math.ceil(lines.length / 3);
  return [
    lines.slice(0, size),
    lines.slice(size, size * 2),
    lines.slice(size * 2),
  ];
}

/**
 * Căn giữa quốc hiệu / quốc ngữ / tiêu đề; xử lý 1 hoặc 2 khối ký tên cuối văn bản.
 */
export function applyVietnameseFormTemplateLayout(html: string): string {
  if (!html || typeof html !== "string") return html || "";
  if (typeof document === "undefined") return html;

  const wrapper = document.createElement("div");
  wrapper.innerHTML = html;

  const children = () => Array.from(wrapper.children) as HTMLElement[];

  const handleTableSignatures = (): boolean => {
    const last = wrapper.lastElementChild;
    if (!last || last.tagName !== "TABLE") return false;

    // Skip processing if this table already has our signature layout marker
    if (last.getAttribute("data-vn-layout")) return false;

    const row = last.querySelector("tr");
    if (!row) return false;
    const cells = row.querySelectorAll("td, th");

    // Only process 2 or 3 cell tables (signature layout)
    if (cells.length !== 2 && cells.length !== 3) return false;

    // Check if table content looks like signatures (strong keyword match required)
    const t = plainText(last).toLowerCase();
    const hasSignatureKeywords =
      /ký\s*tên|chữ\s*ký|người\s*ký|k\.\s*t\.|tm\.|đại\s*diện|giám\s*đốc|trưởng\s*phòng|phó\s*giám|chủ\s*tịch/i.test(
        t,
      );

    // Skip if table is too large (not a signature table)
    if (!hasSignatureKeywords && plainText(last).length > 400) return false;

    // Only proceed if we have strong signature indicators
    if (!hasSignatureKeywords && plainText(last).length < 20) return false;

    try {
      // Convert signature table to paragraph-based layout so Quill does not crash
      // when importing plain HTML tables from old templates.
      const htmlCells = Array.from(cells).map(
        (c) => (c as HTMLElement).innerHTML,
      );
      const sigHtml = buildSignatureColumns(htmlCells);

      // Parse table/paragraph HTML and replace the original table
      const tempDiv = document.createElement("div");
      tempDiv.innerHTML = sigHtml;
      const sigElement = tempDiv.firstElementChild as HTMLElement;
      if (sigElement) {
        sigElement.setAttribute(
          "data-vn-layout",
          htmlCells.length === 3 ? "sig-triple" : "sig-double",
        );
        wrapper.replaceChild(sigElement, last);
        return true;
      }
    } catch {
      // If conversion fails, leave table as-is to avoid breaking template
      return false;
    }
    return false;
  };

  handleTableSignatures();

  const handleBrBasedSignatureParagraph = (): boolean => {
    const all = children();
    const candidate = all[all.length - 1];
    if (!candidate || candidate.tagName !== "P") return false;
    if (candidate.getAttribute("data-vn-layout")) return false;

    const raw = candidate.innerHTML;
    if (!/<br\s*\/?\s*>/i.test(raw)) return false;

    const lines = raw
      .split(/<br\s*\/?\s*>/gi)
      .map((line) => line.trim())
      .filter((line) => plainTextFromHtmlFragment(line).length > 0);

    if (lines.length < 2) return false;

    const headingCount = lines.filter((line) =>
      isLikelySignatureHeading(plainTextFromHtmlFragment(line)),
    ).length;
    const sigLikeCount = lines.filter((line) =>
      isLikelySignatureTail(plainTextFromHtmlFragment(line)),
    ).length;
    if (sigLikeCount < 2) return false;

    if (headingCount >= 3 || lines.length >= 6) {
      const groups = splitSignatureLineGroups(lines, 3).filter(
        (g) => g.length > 0,
      );
      if (groups.length >= 3) {
        const sigHtml = buildSignatureColumns(
          groups.slice(0, 3).map((g) => g.join("<br />")),
        );
        const tempDiv = document.createElement("div");
        tempDiv.innerHTML = sigHtml;
        const sigElement = tempDiv.firstElementChild as HTMLElement;
        if (sigElement) {
          sigElement.setAttribute("data-vn-layout", "sig-triple");
          wrapper.replaceChild(sigElement, candidate);
          return true;
        }
      }
    }

    if (headingCount >= 2 || lines.length >= 4) {
      const groups = splitSignatureLineGroups(lines, 2).filter(
        (g) => g.length > 0,
      );
      if (groups.length >= 2) {
        const sigHtml = buildSignatureColumns(
          groups.slice(0, 2).map((g) => g.join("<br />")),
        );
        const tempDiv = document.createElement("div");
        tempDiv.innerHTML = sigHtml;
        const sigElement = tempDiv.firstElementChild as HTMLElement;
        if (sigElement) {
          sigElement.setAttribute("data-vn-layout", "sig-double");
          wrapper.replaceChild(sigElement, candidate);
          return true;
        }
      }
    }

    if (headingCount >= 1) {
      candidate.setAttribute(
        "style",
        mergeTextAlign(candidate.getAttribute("style"), "right"),
      );
      candidate.setAttribute("data-vn-layout", "sig-single");
      return true;
    }

    return false;
  };

  handleBrBasedSignatureParagraph();

  const blocks = children();

  /** Chỉ quốc hiệu / quốc ngữ — các <p> đầu khớp từ khóa */
  let idx = 0;
  while (idx < blocks.length) {
    const el = blocks[idx];
    if (el.tagName !== "P") break;
    if (el.getAttribute("data-vn-layout")) {
      idx++;
      continue;
    }
    const t = plainText(el);
    if (isHeaderLine(t)) {
      el.setAttribute(
        "style",
        mergeTextAlign(el.getAttribute("style"), "center"),
      );
      el.setAttribute("data-vn-layout", "header");
      idx++;
      continue;
    }
    break;
  }

  /**
   * Sau phần đầu: gạch ngang <hr>, dòng kẻ ___/---, tiêu đề in hoa — đều căn giữa.
   * Trước đây gặp <hr> hoặc <p> trang trí thì vòng lặp dừng nên tiêu đề không được xử lý.
   */
  let titleCount = 0;
  const maxTitleBlock = 8;
  while (idx < blocks.length && titleCount < maxTitleBlock) {
    const el = blocks[idx];
    if (el.tagName === "HR") {
      const h = el as HTMLElement;
      h.setAttribute("data-vn-layout", "title");
      h.setAttribute(
        "style",
        mergeTextAlign(h.getAttribute("style"), "center"),
      );
      idx++;
      continue;
    }
    if (el.tagName !== "P") break;
    if (el.getAttribute("data-vn-layout")) {
      idx++;
      continue;
    }
    const t = plainText(el);
    if (isDecorativeTitleLine(t)) {
      el.setAttribute(
        "style",
        mergeTextAlign(el.getAttribute("style"), "center"),
      );
      el.setAttribute("data-vn-layout", "title");
      idx++;
      continue;
    }
    if (isTitleLine(t, el)) {
      el.setAttribute(
        "style",
        mergeTextAlign(el.getAttribute("style"), "center"),
      );
      el.setAttribute("data-vn-layout", "title");
      titleCount++;
      idx++;
      continue;
    }
    break;
  }

  /**
   * Ngày tháng: search sau title block, căn phải.
   * Thường nằm ngay sau tiêu đề hoặc trước nội dung chính.
   */
  let dateCount = 0;
  const maxDateBlock = 3;
  while (idx < blocks.length && dateCount < maxDateBlock) {
    const el = blocks[idx];
    if (el.tagName !== "P") break;
    if (el.getAttribute("data-vn-layout")) {
      idx++;
      continue;
    }
    const t = plainText(el);
    if (looksLikeDate(t)) {
      el.setAttribute("data-vn-layout", "date");
      dateCount++;
      idx++;
      continue;
    }
    // Stop if we encounter non-date content
    if (t.length > 80) break;
    idx++;
  }

  /** Chữ ký: gom cụm cuối văn bản để hỗ trợ 1/2/3 chữ ký kể cả dạng nhiều dòng */
  const live = children();
  if (live.length < 1) return wrapper.innerHTML;

  const last = live[live.length - 1];
  const prev = live.length >= 2 ? live[live.length - 2] : null;
  const third = live.length >= 3 ? live[live.length - 3] : null;

  if (last.tagName === "P" && alreadyMergedDoubleSig(last)) {
    return wrapper.innerHTML;
  }

  const trailingSignatureParas: HTMLElement[] = [];
  for (let i = live.length - 1; i >= 0; i--) {
    const el = live[i];
    if (el.tagName !== "P") {
      if (trailingSignatureParas.length > 0) break;
      continue;
    }
    const t = plainText(el);
    if (isLikelySignatureTail(t)) {
      trailingSignatureParas.unshift(el);
      continue;
    }
    if (trailingSignatureParas.length > 0) break;
  }

  if (trailingSignatureParas.length > 0) {
    if (trailingSignatureParas.length === 2) {
      const t0 = plainText(trailingSignatureParas[0]);
      const t1 = plainText(trailingSignatureParas[1]);
      const likelyPair =
        /chữ\s*ký|người\s*ký|ký\s*tên|ghi\s*rõ\s*họ\s*tên/i.test(t0) &&
        /chữ\s*ký|người\s*ký|ký\s*tên|ghi\s*rõ\s*họ\s*tên/i.test(t1);
      if (likelyPair) {
        const sigHtml = buildSignatureColumns([
          trailingSignatureParas[0].innerHTML,
          trailingSignatureParas[1].innerHTML,
        ]);
        const tempDiv = document.createElement("div");
        tempDiv.innerHTML = sigHtml;
        const sigElement = tempDiv.firstElementChild as HTMLElement;
        if (sigElement) {
          sigElement.setAttribute("data-vn-layout", "sig-double");
          const startNode = trailingSignatureParas[0];
          wrapper.insertBefore(sigElement, startNode);
          trailingSignatureParas.forEach((p) => wrapper.removeChild(p));
          return wrapper.innerHTML;
        }
      }
    }

    const compactTwoCols =
      trailingSignatureParas.length >= 2
        ? tryBuildTwoColumnSignatureFromParagraphs(trailingSignatureParas)
        : null;

    if (compactTwoCols) {
      const sigHtml = buildSignatureColumns(compactTwoCols);
      const tempDiv = document.createElement("div");
      tempDiv.innerHTML = sigHtml;
      const sigElement = tempDiv.firstElementChild as HTMLElement;
      if (sigElement) {
        sigElement.setAttribute("data-vn-layout", "sig-double");
        const startNode = trailingSignatureParas[0];
        wrapper.insertBefore(sigElement, startNode);
        trailingSignatureParas.forEach((p) => wrapper.removeChild(p));
        return wrapper.innerHTML;
      }
    }

    const headingCount = trailingSignatureParas.filter((p) =>
      isLikelySignatureHeading(plainText(p)),
    ).length;
    const startNode = trailingSignatureParas[0];

    if (headingCount >= 3 || trailingSignatureParas.length >= 6) {
      const groups = splitSignatureGroups(trailingSignatureParas, 3).filter(
        (g) => g.length > 0,
      );
      if (groups.length >= 3) {
        const sigHtml = buildSignatureColumns(
          groups.slice(0, 3).map(joinSignatureColumnBlocks),
        );
        const tempDiv = document.createElement("div");
        tempDiv.innerHTML = sigHtml;
        const sigElement = tempDiv.firstElementChild as HTMLElement;
        if (sigElement) {
          sigElement.setAttribute("data-vn-layout", "sig-triple");
          wrapper.insertBefore(sigElement, startNode);
          trailingSignatureParas.forEach((p) => wrapper.removeChild(p));
          return wrapper.innerHTML;
        }
      }
    }

    if (headingCount >= 2 || trailingSignatureParas.length >= 4) {
      const groups = splitSignatureGroups(trailingSignatureParas, 2).filter(
        (g) => g.length > 0,
      );
      if (groups.length >= 2) {
        const sigHtml = buildSignatureColumns(
          groups.slice(0, 2).map(joinSignatureColumnBlocks),
        );
        const tempDiv = document.createElement("div");
        tempDiv.innerHTML = sigHtml;
        const sigElement = tempDiv.firstElementChild as HTMLElement;
        if (sigElement) {
          sigElement.setAttribute("data-vn-layout", "sig-double");
          wrapper.insertBefore(sigElement, startNode);
          trailingSignatureParas.forEach((p) => wrapper.removeChild(p));
          return wrapper.innerHTML;
        }
      }
    }

    trailingSignatureParas.forEach((p) => {
      p.setAttribute("style", mergeTextAlign(p.getAttribute("style"), "right"));
      p.setAttribute("data-vn-layout", "sig-single");
    });
    return wrapper.innerHTML;
  }

  if (
    third &&
    prev &&
    last.tagName === "P" &&
    prev.tagName === "P" &&
    third.tagName === "P"
  ) {
    const t0 = plainText(third);
    const t1 = plainText(prev);
    const t2 = plainText(last);
    const allShort = t0.length < 300 && t1.length < 300 && t2.length < 300;
    const allSig =
      isSignatureParagraph(t0) &&
      isSignatureParagraph(t1) &&
      isSignatureParagraph(t2);
    if (allShort && allSig) {
      const sigHtml = buildSignatureColumns([
        third.innerHTML,
        prev.innerHTML,
        last.innerHTML,
      ]);
      const tempDiv = document.createElement("div");
      tempDiv.innerHTML = sigHtml;
      const sigElement = tempDiv.firstElementChild as HTMLElement;
      if (sigElement) {
        sigElement.setAttribute("data-vn-layout", "sig-triple");
        wrapper.insertBefore(sigElement, third);
        wrapper.removeChild(third);
        wrapper.removeChild(prev);
        wrapper.removeChild(last);
        return wrapper.innerHTML;
      }
    }
  }

  if (prev && last.tagName === "P" && prev.tagName === "P") {
    const t0 = plainText(prev);
    const t1 = plainText(last);
    const bothShort = t0.length < 300 && t1.length < 300;
    const bothSig = isSignatureParagraph(t0) && isSignatureParagraph(t1);
    const oneSigPair =
      bothShort &&
      (bothSig ||
        isSignatureParagraph(t0) ||
        isSignatureParagraph(t1) ||
        (/ký|tm\.|đại\s*diện|giám\s*đốc/i.test(t0) &&
          /ký|tm\.|đại\s*diện|giám\s*đốc/i.test(t1)));

    if (oneSigPair) {
      const sigHtml = buildSignatureColumns([prev.innerHTML, last.innerHTML]);
      const tempDiv = document.createElement("div");
      tempDiv.innerHTML = sigHtml;
      const sigElement = tempDiv.firstElementChild as HTMLElement;
      if (sigElement) {
        sigElement.setAttribute("data-vn-layout", "sig-double");
        wrapper.insertBefore(sigElement, prev);
        wrapper.removeChild(prev);
        wrapper.removeChild(last);
        return wrapper.innerHTML;
      }
    }
  }

  if (
    last.tagName === "P" &&
    (isSignatureParagraph(plainText(last)) ||
      (plainText(last).length < 240 && /\.{3,}|_{3,}/.test(plainText(last))))
  ) {
    const all = children();
    const startIdx = all.indexOf(last);
    for (let j = startIdx; j >= 0; j--) {
      const el = all[j];
      if (el.tagName !== "P" || alreadyMergedDoubleSig(el)) break;
      const t = plainText(el);
      el.setAttribute(
        "style",
        mergeTextAlign(el.getAttribute("style"), "right"),
      );
      el.setAttribute("data-vn-layout", "sig-single");
      if (t.length > 420) break;
      if (j < startIdx && !isSignatureParagraph(t) && t.length > 140) break;
    }
  }

  return wrapper.innerHTML;
}

/**
 * Apply safe layout transformations that don't break quill-better-table:
 * - Center titles (in-place attribute modification)
 * - Right-align dates (in-place attribute modification)
 * Does NOT transform signature tables to preserve quill-better-table compatibility.
 */
/**
 * SAFE transformations for template loading - Minimal DOM manipulation to prevent Quill crashes.
 * - Centers titles and headers
 * - Right-aligns dates
 * - Preserves table structure (no modifications that break quill-better-table)
 * - Converts signature paragraphs to proper signature table layout (visual only, safe for schema)
 */
export function applySafeLayoutTransformations(html: string): string {
  if (!html || typeof html !== "string") return html || "";
  if (typeof document === "undefined") return html;

  const wrapper = document.createElement("div");
  wrapper.innerHTML = html;

  const children = () => Array.from(wrapper.children) as HTMLElement[];

  // Header: quốc hiệu / quốc ngữ — center align
  let idx = 0;
  while (idx < children().length) {
    const el = children()[idx];
    if (el.tagName !== "P") break;
    if (el.getAttribute("data-vn-layout")) {
      idx++;
      continue;
    }
    const t = plainText(el);
    if (isHeaderLine(t)) {
      el.setAttribute(
        "style",
        mergeTextAlign(el.getAttribute("style"), "center"),
      );
      el.setAttribute("data-vn-layout", "header");
      idx++;
      continue;
    }
    break;
  }

  // Intro scan: detect title/date regardless of ordering (date can appear before title).
  let titleCount = 0;
  let dateCount = 0;
  const maxTitleBlock = 8;
  const maxDateBlock = 3;
  const introScanMax = 14;
  let scanned = 0;

  while (idx + scanned < children().length && scanned < introScanMax) {
    const el = children()[idx + scanned];
    scanned++;

    if (el.getAttribute("data-vn-layout")) {
      continue;
    }

    if (el.tagName === "HR") {
      if (titleCount < maxTitleBlock) {
        const h = el as HTMLElement;
        h.setAttribute("data-vn-layout", "title");
        h.setAttribute(
          "style",
          mergeTextAlign(h.getAttribute("style"), "center"),
        );
        titleCount++;
      }
      continue;
    }

    if (el.tagName !== "P") {
      if (titleCount > 0 || dateCount > 0) break;
      continue;
    }

    const t = plainText(el);
    if (dateCount < maxDateBlock && looksLikeDate(t)) {
      el.setAttribute("data-vn-layout", "date");
      dateCount++;
      continue;
    }

    if (
      titleCount < maxTitleBlock &&
      (isDecorativeTitleLine(t) || isTitleLine(t, el))
    ) {
      el.setAttribute(
        "style",
        mergeTextAlign(el.getAttribute("style"), "center"),
      );
      el.setAttribute("data-vn-layout", "title");
      titleCount++;
      continue;
    }

    // Stop scanning when we are clearly in body text.
    if (t.length > 180 && titleCount > 0) break;
  }

  collectDateElements(wrapper).forEach((el) => {
    el.setAttribute("data-vn-layout", "date");
  });

  return wrapper.innerHTML;
}

/** Sau khi tải Word hoặc nạp biểu mẫu loại VB — gọi hàm này. */
export function finalizeTemplateHtml(html: string | undefined | null): string {
  const step1 = normalizePageBreaksForPdf(html);
  // Apply only safe transformations (titles, dates) - skip table transformations
  // to avoid breaking quill-better-table during template loading.
  try {
    const safe = applySafeLayoutTransformations(step1);
    return normalizeOrgNationalHeaderHtml(safe);
  } catch {
    // If layout application fails, return unmodified HTML to ensure template loads
    try {
      return normalizeOrgNationalHeaderHtml(step1);
    } catch {
      return step1;
    }
  }
}

const QUILL_FONT_CLASS_TO_FAMILY: Record<string, string> = {
  "ql-font-arial": "Arial, sans-serif",
  "ql-font-times-new-roman": '"Times New Roman", Times, serif',
  "ql-font-calibri": "Calibri, sans-serif",
  "ql-font-roboto": "Roboto, sans-serif",
  "ql-font-tahoma": "Tahoma, sans-serif",
  "ql-font-verdana": "Verdana, sans-serif",
  "ql-font-georgia": "Georgia, serif",
  "ql-font-garamond": "Garamond, serif",
  "ql-font-palatino": '"Palatino Linotype", Palatino, serif',
  "ql-font-courier-new": '"Courier New", Courier, monospace',
  "ql-font-helvetica": "Helvetica, Arial, sans-serif",
  "ql-font-segoe-ui": '"Segoe UI", sans-serif',
};

/** Biểu mẫu cũ lưu bằng Quill (class ql-font-*, ql-size-*) → inline style để Tiptap đọc được. */
export function migrateQuillMarkupToInlineStyles(
  html: string | undefined | null,
): string {
  const input = (html ?? "").toString();
  if (!input || !/\bql-(font|size)-/i.test(input)) return input;
  if (typeof document === "undefined") return input;

  const wrapper = document.createElement("div");
  wrapper.innerHTML = input;

  wrapper.querySelectorAll<HTMLElement>('[class*="ql-"]').forEach((el) => {
    const classes = (el.getAttribute("class") ?? "")
      .split(/\s+/)
      .filter(Boolean);
    let style = el.getAttribute("style") ?? "";

    for (const cls of classes) {
      if (QUILL_FONT_CLASS_TO_FAMILY[cls]) {
        style = style.replace(/font-family\s*:\s*[^;]+;?/gi, "").trim();
        style = style
          ? `${style}; font-family: ${QUILL_FONT_CLASS_TO_FAMILY[cls]}`
          : `font-family: ${QUILL_FONT_CLASS_TO_FAMILY[cls]}`;
      }
      const sizeMatch = /^ql-size-(\d+(?:\.\d+)?px)$/i.exec(cls);
      if (sizeMatch) {
        style = style.replace(/font-size\s*:\s*[^;]+;?/gi, "").trim();
        style = style
          ? `${style}; font-size: ${sizeMatch[1]}`
          : `font-size: ${sizeMatch[1]}`;
      }
    }

    const kept = classes.filter(
      (c) => !c.startsWith("ql-font-") && !c.startsWith("ql-size-"),
    );
    if (style) el.setAttribute("style", style);
    if (kept.length > 0) el.setAttribute("class", kept.join(" "));
    else el.removeAttribute("class");
  });

  return wrapper.innerHTML;
}

/**
 * Nạp biểu mẫu vào Tiptap — giữ font/style/bảng như admin (không rebuild ô bảng thành text thuần).
 */
export function finalizeTemplateForTiptapEditor(
  html: string | undefined | null,
): string {
  const migrated = migrateQuillMarkupToInlineStyles(html);
  const safe = finalizeTemplateHtml(migrated);
  try {
    return applyVietnameseFormTemplateLayout(safe);
  } catch {
    return safe;
  }
}

/**
 * Editor-only formatter:
 * - applies safe text/date/title alignment
 * - rebuilds tables into simplified safe table markup before setting Quill value
 *   to preserve layout while avoiding quill-better-table clipboard parser crashes.
 */
export function finalizeTemplateEditorHtml(
  html: string | undefined | null,
): string {
  const safe = finalizeTemplateHtml(html);
  try {
    const withSigLayout = applyVietnameseFormTemplateLayout(safe);
    return normalizeTablesForEditor(withSigLayout);
  } catch {
    return safe;
  }
}

/**
 * Submit-only formatter:
 * - keeps table/content layout
 * - hides borders for non-signature tables so generated PDF is clean
 * - does not affect editor display (caller should only use this on submit payload)
 */
export function prepareTemplateHtmlForSubmit(
  html: string | undefined | null,
): string {
  const source = (html ?? "").toString();
  if (!source) return "";
  if (typeof document === "undefined") return source;

  const wrapper = document.createElement("div");
  wrapper.innerHTML = source;

  // IMPORTANT: some payloads may accidentally include Quill UI markup
  // (e.g. toolbar). For PDF generation we only want the actual editor content.
  const editorEl = wrapper.querySelector(".ql-editor");
  if (editorEl) {
    wrapper.innerHTML = editorEl.innerHTML;
  } else {
    // Best-effort: remove toolbar-like nodes if present.
    wrapper.querySelectorAll(".ql-toolbar").forEach((n) => n.remove());
    wrapper.querySelectorAll(".ql-container").forEach((n) => n.remove());
  }

  const tables = Array.from(
    wrapper.querySelectorAll("table"),
  ) as HTMLTableElement[];
  tables.forEach((table) => {
    const isSignatureTable =
      table.getAttribute("data-vn-layout") === "sig-table" ||
      table.classList.contains("vn-signature-table");
    if (isSignatureTable) return;

    table.classList.remove(
      "ql-table-border",
      "table-border-all",
      "table-border-outer",
      "table-border-inner",
    );
    table.classList.add("table-border-none");
    table.setAttribute("data-table-border-mode", "none");
    table.style.border = "none";

    const cells = table.querySelectorAll("td,th");
    cells.forEach((cell) => {
      (cell as HTMLElement).style.border = "none";
    });
  });

  return normalizeOrgNationalHeaderHtml(wrapper.innerHTML);
}

/**
 * Preview-only formatter (admin template preview / read-only render):
 * safe alignment + full Vietnamese signature layout conversion.
 */
export function finalizeTemplatePreviewHtml(
  html: string | undefined | null,
): string {
  const step1 = normalizePageBreaksForPdf(html);
  try {
    const safe = applySafeLayoutTransformations(step1);
    return applyVietnameseFormTemplateLayout(safe);
  } catch {
    return step1;
  }
}

/** Xem chi tiết văn bản / preview chỉ đọc — giữ bố cục hành chính VN như khi soạn thảo. */
export function prepareDocumentContentForReadOnlyView(
  html: string | undefined | null,
): string {
  const migrated = migrateQuillMarkupToInlineStyles(html);
  return finalizeTemplatePreviewHtml(migrated);
}
