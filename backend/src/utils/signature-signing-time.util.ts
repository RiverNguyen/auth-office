import { VIETNAM_TIME_ZONE } from './datetime-vi.util';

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

/**
 * Thêm dòng "Thời gian ký" vào ảnh chữ ký tại thời điểm ký thật (realtime).
 * Ảnh mẫu trong Hồ sơ không nên bake sẵn thời gian.
 */
export async function appendSigningTimeToSignaturePng(
  pngBytes: Buffer,
  signedAt: Date = new Date(),
  lang: 'vi' | 'en' = 'vi',
): Promise<Buffer> {
  const sharp = require('sharp') as typeof import('sharp');
  const meta = await sharp(pngBytes).metadata();
  const width = meta.width ?? 600;
  const height = meta.height ?? 240;
  const label = lang === 'vi' ? 'Thời gian ký:' : 'Signing time:';
  const text = `${label} ${formatSigningTimestampVi(signedAt)}`;
  const textX = width >= 500 ? 260 : Math.round(width * 0.433);
  const lineTop =
    height >= 180 ? Math.round(height * 0.28) : Math.round(height * 0.26);
  const fontSize = width >= 500 ? 11 : Math.max(7, Math.round(width * 0.018));
  const lineShift = Math.max(fontSize + 9, Math.round(height * 0.085));
  const splitX = Math.max(0, textX - 8);
  const rightWidth = Math.max(1, width - splitX);
  const topRightHeight = Math.max(1, lineTop);
  const lowerHeight = Math.max(1, height - lineTop - lineShift);

  const leftRegion = await sharp(pngBytes)
    .extract({ left: 0, top: 0, width: splitX, height })
    .png()
    .toBuffer();
  const topRightRegion = await sharp(pngBytes)
    .extract({
      left: splitX,
      top: 0,
      width: rightWidth,
      height: topRightHeight,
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

  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <text x="${textX}" y="${lineTop + fontSize}" font-family="Inter, Arial, sans-serif" font-size="${fontSize}" fill="#334155">${escapeXml(text)}</text>
  </svg>`;

  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      { input: leftRegion, top: 0, left: 0 },
      { input: topRightRegion, top: 0, left: splitX },
      { input: lowerRightRegion, top: lineTop + lineShift, left: splitX },
      { input: Buffer.from(svg), top: 0, left: 0 },
    ])
    .png()
    .toBuffer();
}
