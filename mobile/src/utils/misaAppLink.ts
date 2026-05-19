import { Linking } from 'react-native';
import signatureService from '../services/signatureService';

const MISA_SCHEMES = ['misaesign', 'vnptsmartca', 'viettelca'];

function buildFallbackUrls(documentId: number, transactionId?: string) {
  const callback = encodeURIComponent(`eoffice-bateco://signature-success?documentId=${documentId}`);
  const urls: string[] = [];
  if (transactionId) {
    urls.push(
      `misaesign://sign?documentId=${documentId}&tranId=${encodeURIComponent(transactionId)}&callback=${callback}`,
    );
    urls.push(`misaesign://transaction?transactionId=${encodeURIComponent(transactionId)}`);
  }
  urls.push(`misaesign://sign?documentId=${documentId}&callback=${callback}`);
  urls.push('misaesign://');
  return urls;
}

/**
 * Mở app MISA eSign sau khi đã initiate giao dịch ký (remote signing).
 * Ưu tiên signingUrl từ initSigning (cấu hình Admin), sau đó deep link misaesign://
 */
export async function openMisaEsignApp(
  documentId: number,
  transactionId?: string,
): Promise<{ opened: boolean; url?: string }> {
  // Đã initiate rồi — chỉ mở deep link, tránh gọi thêm API (dễ timeout / Network Error).
  if (!transactionId) {
    try {
      const init = await signatureService.initSigning(documentId, 'MISA_ESIGN');
      const signingUrl = init?.signingUrl;
      if (signingUrl) {
        const can = await Linking.canOpenURL(signingUrl);
        if (can) {
          await Linking.openURL(signingUrl);
          return { opened: true, url: signingUrl };
        }
      }
    } catch {
      // fallback deep links
    }
  }

  for (const url of buildFallbackUrls(documentId, transactionId)) {
    try {
      const can = await Linking.canOpenURL(url);
      if (can) {
        await Linking.openURL(url);
        return { opened: true, url };
      }
    } catch {
      // try next
    }
  }

  return { opened: false };
}

export const misaQuerySchemes = MISA_SCHEMES;
