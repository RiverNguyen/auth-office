import { router } from 'expo-router';

export type DocumentDetailFrom =
  | 'documents'
  | 'publishing'
  | 'notifications'
  | 'archive'
  | 'dashboard'
  | 'near-overdue'
  | 'ai-chat';

/** Mở chi tiết văn bản qua route gốc (ổn định trên iOS hơn nested drawer stack). */
export function openDocumentDetail(
  documentId: number | string,
  from?: DocumentDetailFrom,
) {
  router.push({
    pathname: '/document-detail',
    params: {
      id: String(documentId),
      ...(from ? { from } : {}),
    },
  });
}
