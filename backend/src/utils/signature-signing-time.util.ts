import { VIETNAM_TIME_ZONE } from './datetime-vi.util';

/** Khớp MisaSignatureCreatorModal PREVIEW_BASE_* (logical px trước exportScale). */
const LAYOUT_BASE_W = 800;
const LAYOUT_BASE_H = 340;
/** fontSize mặc định trong creator; dòng thời gian dùng fontSize - 1. */
const LAYOUT_FONT_SIZE = 14;

/** Format giống MISA creator: dd/mm/yyyy HH:mm:ss +07:00 */
export function formatSigningTimestampVi(
  value: Date | string | number = new Date(),
): string {
  const date = value instanceof Date ? value : new Date(value);
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: VIETNAM_TIME_ZONE,
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00';

  const oh = '07';
  const om = '00';

  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}:${get('second')} +${oh}:${om}`;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isDarkInk(r: number, g: number, b: number, a: number): boolean {
  if (a < 96) return false;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma < 175;
}

type LayoutMode = 'horizontal' | 'vertical';

type TimeSlot = {
  layout: LayoutMode;
  textX: number;
  lineTop: number;
  fontSize: number;
  /** true = đã có khoảng trống sẵn trong mẫu → chỉ overlay, không đẩy ảnh */
  hasReservedGap: boolean;
};

function rowInkDensity(
  data: Buffer,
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
    if (isDarkInk(data[i], data[i + 1], data[i + 2], data[i + 3])) ink++;
  }
  return total === 0 ? 0 : ink / total;
}

function detectLayout(
  data: Buffer,
  width: number,
  height: number,
): LayoutMode {
  // Marker từ MisaSignatureCreatorModal (góc dưới-trái).
  const mi = (height - 1) * width * 4;
  if (
    data[mi + 1] === 0x4d &&
    data[mi + 2] === 0x53 &&
    (data[mi + 3] ?? 0) >= 200
  ) {
    return data[mi] === 2 ? 'vertical' : 'horizontal';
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
      if (!isDarkInk(data[i], data[i + 1], data[i + 2], data[i + 3])) continue;
      if (x < third) left++;
      else if (x < third * 2) mid++;
      else right++;
    }
  }
  const total = left + mid + right;
  if (total < 8) {
    return width / Math.max(height, 1) >= 2 ? 'horizontal' : 'vertical';
  }
  if (mid >= right * 0.9 && mid >= left * 0.9) return 'vertical';
  if (right > mid * 1.25 && right > left * 1.4) return 'horizontal';
  if (Math.abs(left - right) <= mid * 0.55) return 'vertical';
  return right > left ? 'horizontal' : 'vertical';
}

function findReservedGapY(
  data: Buffer,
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
  data: Buffer,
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

  if (layout === 'horizontal') {
    const splitX = Math.round(width * 0.42);
    const textX = splitX + Math.round(20 * (width / LAYOUT_BASE_W));
    const x0 = Math.min(width - 2, Math.max(0, splitX + 4));
    const x1 = width;
    const y0 = Math.round(height * 0.08);
    const y1 = Math.round(height * 0.95);
    const gapY = findReservedGapY(
      data,
      width,
      height,
      x0,
      x1,
      y0,
      y1,
      lineGap,
    );
    if (gapY != null) {
      return {
        layout,
        textX,
        lineTop: gapY,
        fontSize,
        hasReservedGap: true,
      };
    }
    // Fallback: vị trí dòng thời gian mặc định (sau nhãn + tổ chức) khi mẫu cũ không chừa gap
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
  const y0 = Math.round(height * 0.44);
  const y1 = Math.round(height * 0.97);
  const gapY = findReservedGapY(
    data,
    width,
    height,
    Math.round(width * 0.12),
    Math.round(width * 0.88),
    y0,
    y1,
    lineGap,
  );
  if (gapY != null) {
    return {
      layout,
      textX,
      lineTop: gapY,
      fontSize,
      hasReservedGap: true,
    };
  }
  // Layout dọc: luôn overlay giữa khung, không đẩy ảnh.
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
 * Thêm dòng "Thời gian ký" vào ảnh chữ ký tại thời điểm ký thật (realtime).
 * Ảnh mẫu trong Hồ sơ không bake sẵn thời gian — creator chừa 1 dòng trống;
 * hàm này ghi vào đúng khoảng đó (cùng khối text chữ ký số).
 */
export async function appendSigningTimeToSignaturePng(
  pngBytes: Buffer,
  signedAt: Date = new Date(),
  lang: 'vi' | 'en' = 'vi',
): Promise<Buffer> {
  const sharp = require('sharp') as typeof import('sharp');
  const meta = await sharp(pngBytes).metadata();
  const width = meta.width ?? LAYOUT_BASE_W;
  const height = meta.height ?? LAYOUT_BASE_H;
  const label = lang === 'vi' ? 'Thời gian ký:' : 'Signing time:';
  const text = `${label} ${formatSigningTimestampVi(signedAt)}`;

  const { data } = await sharp(pngBytes)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const slot = resolveTimeSlot(data, width, height);
  const anchor =
    slot.layout === 'vertical' ? 'middle' : 'start';
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <text x="${slot.textX}" y="${slot.lineTop + slot.fontSize}" text-anchor="${anchor}" font-family="Inter, Arial, sans-serif" font-size="${slot.fontSize}" fill="#334155">${escapeXml(text)}</text>
  </svg>`;

  // Mẫu mới đã chừa dòng → chỉ vẽ đè. Mẫu cũ không có gap → đẩy nhẹ phần dưới
  // trong vùng chữ để tránh đè lên dòng chứng chỉ.
  if (slot.hasReservedGap) {
    return sharp(pngBytes)
      .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
      .png()
      .toBuffer();
  }

  const lineShift = Math.max(
    slot.fontSize + 8,
    Math.round(height * 0.06),
  );
  const splitX =
    slot.layout === 'horizontal'
      ? Math.max(0, Math.round(width * 0.42))
      : 0;
  const rightWidth = Math.max(1, width - splitX);
  const lineTop = Math.max(0, Math.min(height - 2, slot.lineTop));
  const lowerHeight = Math.max(1, height - lineTop - lineShift);

  const leftRegion =
    splitX > 0
      ? await sharp(pngBytes)
          .extract({ left: 0, top: 0, width: splitX, height })
          .png()
          .toBuffer()
      : null;
  const topRightRegion = await sharp(pngBytes)
    .extract({
      left: splitX,
      top: 0,
      width: rightWidth,
      height: Math.max(1, lineTop),
    })
    .png()
    .toBuffer();
  const lowerRightRegion = await sharp(pngBytes)
    .extract({
      left: splitX,
      top: lineTop,
      width: rightWidth,
      height: lowerHeight,
    })
    .png()
    .toBuffer();

  const layers: { input: Buffer; top: number; left: number }[] = [];
  if (leftRegion) layers.push({ input: leftRegion, top: 0, left: 0 });
  layers.push({ input: topRightRegion, top: 0, left: splitX });
  layers.push({
    input: lowerRightRegion,
    top: lineTop + lineShift,
    left: splitX,
  });
  layers.push({ input: Buffer.from(svg), top: 0, left: 0 });

  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(layers)
    .png()
    .toBuffer();
}

export type SignatureBoxLayout = {
  png: Buffer;
  drawWidth: number;
  drawHeight: number;
  offsetX: number;
  offsetY: number;
};

/**
 * Contain căn giữa — giữ tỉ lệ, vừa khít trong khung (khớp object-fit: contain lúc đặt chữ ký).
 */
export async function layoutSignatureImageContainCentered(
  pngBytes: Buffer,
  boxWidthPt: number,
  boxHeightPt: number,
  pixelsPerPoint = 4,
): Promise<SignatureBoxLayout> {
  const sharp = require('sharp') as typeof import('sharp');
  const boxW = Math.max(1, boxWidthPt);
  const boxH = Math.max(1, boxHeightPt);

  const meta = await sharp(pngBytes).ensureAlpha().metadata();
  const imgW = Math.max(1, meta.width ?? 1);
  const imgH = Math.max(1, meta.height ?? 1);
  const fit = Math.min(boxW / imgW, boxH / imgH);
  const drawWidth = imgW * fit;
  const drawHeight = imgH * fit;
  const offsetX = (boxW - drawWidth) / 2;
  const offsetY = (boxH - drawHeight) / 2;

  const minPixelW = Math.round(drawWidth * Math.max(1, pixelsPerPoint));
  const minPixelH = Math.round(drawHeight * Math.max(1, pixelsPerPoint));
  const scaleUp = Math.max(minPixelW / imgW, minPixelH / imgH, 1);

  let png: Buffer;
  if (scaleUp > 1.01) {
    const outW = Math.max(1, Math.round(imgW * scaleUp));
    const outH = Math.max(1, Math.round(imgH * scaleUp));
    png = await sharp(pngBytes)
      .ensureAlpha()
      .resize(outW, outH, {
        fit: 'inside',
        kernel: 'lanczos3',
      })
      .png({ compressionLevel: 2, effort: 1 })
      .toBuffer();
  } else {
    png = await sharp(pngBytes)
      .ensureAlpha()
      .png({ compressionLevel: 2, effort: 1 })
      .toBuffer();
  }

  return { png, drawWidth, drawHeight, offsetX, offsetY };
}
