/** Khớp MisaSignatureCreatorModal PREVIEW_BASE_* + backend signature-signing-time.util */
const LAYOUT_BASE_W = 800;
const LAYOUT_BASE_H = 340;
const LAYOUT_FONT_SIZE = 14;

export function formatSigningTimestampVi(value: Date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  }).formatToParts(value);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "00";

  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get(
    "minute",
  )}:${get("second")} +07:00`;
}

function isDarkInk(r: number, g: number, b: number, a: number): boolean {
  if (a < 96) return false;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma < 175;
}

type LayoutMode = "horizontal" | "vertical";

type TimeSlot = {
  layout: LayoutMode;
  textX: number;
  lineTop: number;
  fontSize: number;
  hasReservedGap: boolean;
};

function rowInkDensity(
  data: Uint8ClampedArray,
  width: number,
  y: number,
  x0: number,
  x1: number,
): number {
  let ink = 0;
  let total = 0;
  for (let x = x0; x < x1; x++) {
    const i = (y * width + x) * 4;
    total++;
    if (isDarkInk(data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!)) ink++;
  }
  return total === 0 ? 0 : ink / total;
}

function detectLayout(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): LayoutMode {
  // Marker từ MisaSignatureCreatorModal (góc dưới-trái).
  const mi = ((height - 1) * width) * 4;
  if (
    data[mi + 1] === 0x4d &&
    data[mi + 2] === 0x53 &&
    data[mi + 3]! >= 200
  ) {
    return data[mi] === 2 ? "vertical" : "horizontal";
  }

  // Phân bố mực nửa dưới: chữ metadata nằm giữa → dọc; lệch phải → ngang.
  const y0 = Math.floor(height * 0.48);
  const third = Math.max(1, Math.floor(width / 3));
  let left = 0;
  let mid = 0;
  let right = 0;
  const step = Math.max(1, Math.floor(Math.min(width, height) / 120));
  for (let y = y0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      if (!isDarkInk(data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!)) continue;
      if (x < third) left++;
      else if (x < third * 2) mid++;
      else right++;
    }
  }
  const total = left + mid + right;
  if (total < 8) {
    return width / Math.max(height, 1) >= 2 ? "horizontal" : "vertical";
  }
  if (mid >= right * 0.9 && mid >= left * 0.9) return "vertical";
  if (right > mid * 1.25 && right > left * 1.4) return "horizontal";
  if (Math.abs(left - right) <= mid * 0.55) return "vertical";
  return right > left ? "horizontal" : "vertical";
}

function findReservedGapY(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  expectedGapPx: number,
): number | null {
  void height;
  const dens: number[] = [];
  for (let y = y0; y < y1; y++) {
    dens.push(rowInkDensity(data, width, y, x0, x1));
  }
  const inkThresh = 0.004;
  const bands: { start: number; end: number }[] = [];
  let i = 0;
  while (i < dens.length) {
    while (i < dens.length && dens[i]! < inkThresh) i++;
    if (i >= dens.length) break;
    const start = i;
    while (i < dens.length && dens[i]! >= inkThresh) i++;
    bands.push({ start: y0 + start, end: y0 + i });
  }
  if (bands.length === 0) return null;

  type GapCand = { gapStart: number; y: number; score: number };
  const cands: GapCand[] = [];

  const pushGap = (gapStart: number, gapH: number) => {
    if (gapH < expectedGapPx * 0.55 || gapH > expectedGapPx * 2.8) return;
    const score = 1 / (1 + Math.abs(gapH - expectedGapPx));
    // Căn gần đỉnh khoảng trống (textBaseline top), giống creator.
    const y = gapStart + Math.round(Math.min(gapH, expectedGapPx) * 0.12);
    cands.push({ gapStart, y, score });
  };

  for (let b = 0; b < bands.length - 1; b++) {
    const gapStart = bands[b]!.end;
    const gapEnd = bands[b + 1]!.start;
    pushGap(gapStart, gapEnd - gapStart);
  }

  // Dòng thời gian chừa ở cuối (sau Tổ chức xác thực / dòng chữ cuối).
  const last = bands[bands.length - 1]!;
  let clear = 0;
  for (let y = last.end; y < y1; y++) {
    if (rowInkDensity(data, width, y, x0, x1) >= inkThresh) break;
    clear++;
  }
  pushGap(last.end, Math.min(clear, expectedGapPx * 3.2));

  if (cands.length === 0) return null;

  // Ưu tiên khoảng trống thấp nhất — tránh nhầm khe giữa tên trong ảnh và dòng tổ chức.
  cands.sort((a, b) => a.gapStart - b.gapStart || a.score - b.score);
  return cands[cands.length - 1]!.y;
}

function resolveTimeSlot(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): TimeSlot {
  const scale = Math.min(width / LAYOUT_BASE_W, height / LAYOUT_BASE_H);
  const fontSize = Math.max(8, Math.round((LAYOUT_FONT_SIZE - 1) * scale));
  const lineGap = Math.max(
    fontSize + 6,
    Math.round((LAYOUT_FONT_SIZE + 7) * scale),
  );
  const layout = detectLayout(data, width, height);

  if (layout === "horizontal") {
    const splitX = Math.round(width * 0.42);
    const textX = splitX + Math.round(20 * (width / LAYOUT_BASE_W));
    const gapY = findReservedGapY(
      data,
      width,
      height,
      Math.min(width - 2, Math.max(0, splitX + 4)),
      width,
      Math.round(height * 0.08),
      Math.round(height * 0.95),
      lineGap,
    );
    if (gapY != null) {
      return { layout, textX, lineTop: gapY, fontSize, hasReservedGap: true };
    }
    const ls = Math.round((LAYOUT_FONT_SIZE + 8) * scale);
    const blockH = ls * 3 + fontSize;
    const cY0 = Math.round((height - blockH) / 2);
    return {
      layout,
      textX,
      lineTop: cY0 + ls * 2,
      fontSize,
      hasReservedGap: false,
    };
  }

  const textX = Math.round(width / 2);
  const gapY = findReservedGapY(
    data,
    width,
    height,
    Math.round(width * 0.12),
    Math.round(width * 0.88),
    Math.round(height * 0.44),
    Math.round(height * 0.97),
    lineGap,
  );
  if (gapY != null) {
    return { layout, textX, lineTop: gapY, fontSize, hasReservedGap: true };
  }
  // Layout dọc: luôn overlay giữa khung, không đẩy ảnh (tránh lệch + “gạch”).
  const bottomTop = Math.round(height * 0.44) + Math.round(14 * scale);
  const bottomBottom = height - Math.round(18 * scale);
  const bottomMid = Math.round((bottomTop + bottomBottom) / 2);
  return {
    layout,
    textX,
    lineTop: bottomMid,
    fontSize,
    hasReservedGap: true,
  };
}

/**
 * Vẽ "Thời gian ký" vào đúng dòng đã chừa trong ảnh mẫu MISA (preview PDF).
 */
export function paintSigningTimeOntoSignatureImage(
  img: HTMLImageElement | HTMLCanvasElement,
  previewSigningTime: string,
): string | null {
  const width =
    ("naturalWidth" in img ? img.naturalWidth : img.width) || LAYOUT_BASE_W;
  const height =
    ("naturalHeight" in img ? img.naturalHeight : img.height) || LAYOUT_BASE_H;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  const slot = resolveTimeSlot(imageData.data, width, height);
  const text = `Thời gian ký: ${previewSigningTime}`;

  if (!slot.hasReservedGap) {
    const lineShift = Math.max(slot.fontSize + 8, Math.round(height * 0.06));
    const splitX =
      slot.layout === "horizontal" ? Math.max(0, Math.round(width * 0.42)) : 0;
    const rightWidth = Math.max(1, width - splitX);
    const lineTop = Math.max(0, Math.min(height - 2, slot.lineTop));
    const lowerHeight = Math.max(1, height - lineTop - lineShift);
    const scratch = document.createElement("canvas");
    scratch.width = width;
    scratch.height = height;
    const sctx = scratch.getContext("2d");
    if (!sctx) return null;
    sctx.drawImage(img, 0, 0, width, height);
    ctx.clearRect(0, 0, width, height);
    if (splitX > 0) {
      ctx.drawImage(scratch, 0, 0, splitX, height, 0, 0, splitX, height);
    }
    ctx.drawImage(
      scratch,
      splitX,
      0,
      rightWidth,
      Math.max(1, lineTop),
      splitX,
      0,
      rightWidth,
      Math.max(1, lineTop),
    );
    ctx.drawImage(
      scratch,
      splitX,
      lineTop,
      rightWidth,
      lowerHeight,
      splitX,
      lineTop + lineShift,
      rightWidth,
      lowerHeight,
    );
  }

  ctx.save();
  ctx.font = `${slot.fontSize}px Inter, Arial, sans-serif`;
  ctx.fillStyle = "#334155";
  ctx.textAlign = slot.layout === "vertical" ? "center" : "left";
  ctx.textBaseline = "top";
  ctx.fillText(text, slot.textX, slot.lineTop);
  ctx.restore();

  return canvas.toDataURL("image/png");
}
