import type { NavigateFunction } from 'react-router-dom';
import { Modal } from 'antd';
import documentService from '@/services/documentService';
import type { Notification } from '@/services/notificationService';

type NotifUser = { id?: string | number; role?: string } | null | undefined;

/**
 * Điều hướng từ thông báo gắn văn bản — cùng logic với màn Thông báo.
 */
export async function navigateFromDocumentNotification(
    navigate: NavigateFunction,
    currentUser: NotifUser,
    item: Pick<Notification, 'referenceType' | 'referenceId'>,
): Promise<void> {
    if (item.referenceType !== 'document' || !item.referenceId) return;

    const role = currentUser?.role;
    const docId = item.referenceId;

    try {
        const res = await documentService.getDocumentById(docId);
        const doc = (res as any)?.data ?? res;
        const docStatus = doc?.status;

        if (docStatus === 'published' || docStatus === 'overdue') {
            navigate(`/archive/incoming/${docId}`);
            return;
        }

        const uId = currentUser?.id ? Number(currentUser.id) : null;
        const isCreator = doc?.createdBy === uId;
        if (isCreator && (docStatus === 'draft' || docStatus === 'rejected')) {
            navigate(`/documents/${docId}`);
            return;
        }

        if (docStatus === 'publishing') {
            navigate(`/publishing/pending/${docId}`);
            return;
        }

        const hasWaiting = Array.isArray(doc?.DocApprovals) &&
            doc.DocApprovals.some((a: { approverId?: number; status?: string }) =>
                a.approverId === uId && a.status === 'waiting');

        if (hasWaiting) {
            if (role === 'SECRETARY') {
                navigate(`/approvals/reviewing/${docId}`);
            } else if (role === 'MANAGER' || role === 'DIRECTOR') {
                navigate(`/signatures/${docId}`);
            } else {
                navigate(`/approvals/reviewing/${docId}`);
            }
            return;
        }

        navigate(`/archive/incoming/${docId}`);
    } catch (err: unknown) {
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (status === 403) {
            Modal.warning({
                title: 'Không có quyền truy cập',
                content: 'Bạn không có quyền thực hiện hành động này. Vui lòng liên hệ Quản trị viên để được cấp quyền phù hợp.',
                okText: 'Đã hiểu',
                centered: true,
            });
        } else {
            navigate(`/documents/${docId}`);
        }
    }
}
