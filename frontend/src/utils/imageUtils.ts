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

/** Pixel gần trắng (nền giấy) → trong suốt. Không đụng mực màu (đỏ/xanh). */
const PAPER_LUMA_CUTOFF = 248;
/** Sai lệch RGB tối đa so với trắng để coi là giấy. */
const PAPER_NEAR_WHITE_DELTA = 18;
/** Alpha yếu hơn mức này sau AI → bỏ (viền mờ / hạt). */
const MIN_MASK_ALPHA = 16;
/** Hạt cô lập: số neighbor có mực tối thiểu để giữ. */
const MIN_INK_NEIGHBORS = 1;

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
 * Làm sạch PNG chữ ký sau AI: chỉ bỏ nền giấy gần trắng, giữ nguyên mực màu
 * (dấu đỏ, bút xanh, nét mảnh) — không ép alpha theo độ tối.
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
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const L = luma(r, g, b);
          const nearWhite =
            L >= PAPER_LUMA_CUTOFF &&
            Math.max(255 - r, 255 - g, 255 - b) <= PAPER_NEAR_WHITE_DELTA;
          if (nearWhite) {
            data[i + 3] = 0;
            continue;
          }
          // Giữ nguyên màu + alpha của mực (đỏ/xanh/đen)
          if (a >= MIN_MASK_ALPHA) inkMask[p] = 1;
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
 * Ảnh có nhiều mực màu (dấu đỏ, bút xanh) — AI cutout dễ ăn mất nét.
 * Chỉ tách nền giấy gần trắng, không chạy model.
 */
export const hasColorfulInk = (imageData: ImageData): boolean => {
  const { data, width, height } = imageData;
  const total = width * height;
  if (total === 0) return false;
  let colorful = 0;
  let sampled = 0;
  const step = Math.max(1, Math.floor(total / 4000));
  for (let p = 0; p < total; p += step) {
    const i = p * 4;
    const a = data[i + 3];
    if (a < 128) continue;
    sampled++;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    if (sat >= 0.22 && luma(r, g, b) <= 230) colorful++;
  }
  if (sampled === 0) return false;
  return colorful / sampled >= 0.08;
};

/**
 * Chỉ xóa nền giấy trắng gần-pure — giữ nguyên mực màu, không qua AI.
 */
export const keyOutNearWhitePaper = (blob: Blob): Promise<Blob> =>
  cleanSignatureInk(blob);

/**
 * Xóa nền nếu cần; ảnh đã cutout thì trả về nguyên bản.
 * Ảnh dấu/chữ ký màu: chỉ key nền trắng, tránh AI làm mất nét.
 */
export const processSignatureBackground = async (
  file: File | Blob,
): Promise<SignatureProcessResult> => {
  const imageData = await readImageData(file);
  if (hasTransparentBackground(imageData)) {
    return { blob: file, removedBackground: false };
  }

  if (hasColorfulInk(imageData)) {
    const blob = await keyOutNearWhitePaper(file);
    return { blob, removedBackground: true };
  }

  const removed = await removeBackground(file, imglyConfig);
  if (!(removed instanceof Blob) || removed.size === 0) {
    throw new Error('Xóa nền thất bại — kết quả rỗng');
  }
  const blob = await cleanSignatureInk(removed);
  return { blob, removedBackground: true };
};
