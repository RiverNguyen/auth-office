/**
 * Xóa nền ảnh chữ ký:
 * - Ảnh đã xóa nền (PNG/WebP có alpha) → giữ nguyên, không xử lý thêm
 * - Ảnh còn nền giấy → @imgly/background-removal + làm sạch lem
 */

import {
  removeBackground,
  type Config,
} from '@imgly/background-removal';

const imglyConfig: Config = {
  model: 'isnet_quint8',
  output: {
    format: 'image/png',
    quality: 0.9,
  },
  debug: false,
};

/** Pixel sáng hơn mức này coi là giấy → trong suốt. */
const PAPER_LUMA_CUTOFF = 175;
/** Alpha yếu hơn mức này sau AI → bỏ (viền mờ / hạt). */
const MIN_MASK_ALPHA = 48;
/** Hạt cô lập: số neighbor có mực tối thiểu để giữ. */
const MIN_INK_NEIGHBORS = 2;

export type SignatureProcessResult = {
  blob: Blob;
  /** false nếu ảnh đã xóa nền sẵn — không chạy AI / lọc mực */
  removedBackground: boolean;
};

const luma = (r: number, g: number, b: number) =>
  0.299 * r + 0.587 * g + 0.114 * b;

const readImageData = (blob: Blob): Promise<ImageData> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Không tạo được canvas'));
          return;
        }
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        resolve(ctx.getImageData(0, 0, canvas.width, canvas.height));
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Không đọc được ảnh chữ ký'));
    };
    img.src = url;
  });

/**
 * Ảnh đã có nền trong suốt (PNG/WebP cutout) — không nên chạy AI/lọc lại.
 */
export const hasTransparentBackground = (imageData: ImageData): boolean => {
  const { data, width, height } = imageData;
  const total = width * height;
  if (total === 0) return false;

  let transparent = 0;
  let opaqueLight = 0;
  let opaqueDark = 0;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 24) {
      transparent++;
      continue;
    }
    if (a < 128) continue;

    const L = luma(data[i], data[i + 1], data[i + 2]);
    if (L >= 200) opaqueLight++;
    else if (L <= 170) opaqueDark++;
  }

  const transparentRatio = transparent / total;
  if (transparentRatio < 0.12) return false;

  const opaqueTotal = total - transparent;
  if (opaqueTotal === 0 || opaqueDark === 0) return false;

  // Nền giấy trắng còn nhiều → vẫn cần xóa nền
  if (opaqueLight / opaqueTotal > 0.55) return false;

  return true;
};

/**
 * Làm sạch PNG chữ ký sau AI: giữ nét mực đậm, bỏ nền giấy / hạt lem.
 */
export const cleanSignatureInk = (blob: Blob): Promise<Blob> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Không tạo được canvas'));
          return;
        }
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);

        const { width, height } = canvas;
        const image = ctx.getImageData(0, 0, width, height);
        const { data } = image;
        const inkMask = new Uint8Array(width * height);

        for (let i = 0, p = 0; i < data.length; i += 4, p++) {
          const a = data[i + 3];
          if (a < MIN_MASK_ALPHA) {
            data[i + 3] = 0;
            continue;
          }
          const L = luma(data[i], data[i + 1], data[i + 2]);
          if (L >= PAPER_LUMA_CUTOFF) {
            data[i + 3] = 0;
            continue;
          }
          const strength = (PAPER_LUMA_CUTOFF - L) / PAPER_LUMA_CUTOFF;
          const inkAlpha = Math.round(
            Math.min(255, Math.max(0, strength * 1.35 * 255)),
          );
          data[i + 3] = Math.min(a, inkAlpha);
          if (data[i + 3] >= MIN_MASK_ALPHA) inkMask[p] = 1;
        }

        const cleaned = new Uint8ClampedArray(data);
        for (let y = 1; y < height - 1; y++) {
          for (let x = 1; x < width - 1; x++) {
            const p = y * width + x;
            if (!inkMask[p]) continue;
            let neighbors = 0;
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dy === 0) continue;
                if (inkMask[(y + dy) * width + (x + dx)]) neighbors++;
              }
            }
            if (neighbors < MIN_INK_NEIGHBORS) {
              cleaned[p * 4 + 3] = 0;
            }
          }
        }

        ctx.putImageData(new ImageData(cleaned, width, height), 0, 0);
        canvas.toBlob(
          (out) => {
            if (!out || out.size === 0) {
              reject(new Error('Làm sạch chữ ký thất bại'));
              return;
            }
            resolve(out);
          },
          'image/png',
        );
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Không đọc được ảnh chữ ký'));
    };
    img.src = url;
  });

/**
 * Xóa nền nếu cần; ảnh đã cutout thì trả về nguyên bản.
 */
export const processSignatureBackground = async (
  file: File | Blob,
): Promise<SignatureProcessResult> => {
  const imageData = await readImageData(file);
  if (hasTransparentBackground(imageData)) {
    return { blob: file, removedBackground: false };
  }

  const removed = await removeBackground(file, imglyConfig);
  if (!(removed instanceof Blob) || removed.size === 0) {
    throw new Error('Xóa nền thất bại — kết quả rỗng');
  }
  const blob = await cleanSignatureInk(removed);
  return { blob, removedBackground: true };
};
