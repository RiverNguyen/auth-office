import type { NavigateFunction } from "react-router-dom";
import { Modal } from "antd";
import documentService from "@/services/documentService";
import type { Notification } from "@/services/notificationService";

type NotifUser = { id?: string | number; role?: string } | null | undefined;
type DocumentNotification = Pick<Notification, "referenceType" | "referenceId"> &
  Partial<Pick<Notification, "title" | "message" | "type">>;

const SIGN_ACTION_TYPES = new Set(["sign", "initial_sign", "approve", "delegate", "delegate_confirm"]);
const SIGN_STATUSES = new Set(["initial_signing", "signing"]);

function isSigningNotification(item: DocumentNotification): boolean {
  const text = `${item.title ?? ""} ${item.message ?? ""}`.toLowerCase();
  return (
    item.type === "signature" ||
    text.includes("ký duyệt") ||
    text.includes("ky duyet") ||
    text.includes("ký nháy") ||
    text.includes("ky nhay") ||
    text.includes("ký số") ||
    text.includes("ky so")
  );
}

function getWaitingActionType(doc: any, username: string | null): string | null {
  if (!username || !Array.isArray(doc?.DocApprovals)) return null;

  const approval = doc.DocApprovals.find(
    (a: { approverId?: number | string; approverUsername?: string; status?: string }) =>
      String(a.approverUsername ?? a.approverId ?? "") === username &&
      a.status === "waiting",
  );
  if (!approval) return null;

  if (approval.action && approval.action !== "pending") {
    return approval.action;
  }

  const step = Array.isArray(doc?.Workflow?.WorkflowSteps)
    ? doc.Workflow.WorkflowSteps.find((s: { id?: number }) => s.id === approval.stepId)
    : null;

  return step?.actionType ?? null;
}

/**
 * Điều hướng từ thông báo gắn văn bản — cùng logic với màn Thông báo.
 */
export async function navigateFromDocumentNotification(
  navigate: NavigateFunction,
  currentUser: NotifUser,
  item: DocumentNotification,
): Promise<void> {
  if (item.referenceType === "repository_file") {
    return;
  }

  if (item.referenceType !== "document" || !item.referenceId) return;

  const docId = item.referenceId;

  if (isSigningNotification(item)) {
    navigate(`/signatures/${docId}`);
    return;
  }

  if (item.type === "publish") {
    navigate(`/archive/incoming/${docId}`);
    return;
  }

  try {
    const res = await documentService.getDocumentById(docId);
    const doc = (res as any)?.data ?? res;
    const docStatus = doc?.status;

    if (docStatus === "uploaded") {
      navigate(`/documents/${docId}`);
      return;
    }

    if (docStatus === "published" || docStatus === "overdue") {
      navigate(`/archive/incoming/${docId}`);
      return;
    }

    const uId = currentUser?.id != null ? String(currentUser.id) : null;
    const isCreator =
      String(doc?.createdByUsername ?? doc?.createdBy ?? "") === String(uId ?? "");
    if (isCreator && (docStatus === "draft" || docStatus === "rejected")) {
      navigate(`/documents/${docId}`);
      return;
    }

    if (docStatus === "publishing") {
      navigate(`/publishing/pending/${docId}`);
      return;
    }

    const waitingActionType = getWaitingActionType(doc, uId);

    if (waitingActionType) {
      if (waitingActionType === "publish") {
        navigate(`/publishing/pending/${docId}`);
      } else if (SIGN_STATUSES.has(docStatus)) {
        navigate(`/signatures/${docId}`);
      } else if (SIGN_ACTION_TYPES.has(waitingActionType)) {
        navigate(`/signatures/${docId}`);
      } else {
        navigate(`/approvals/reviewing/${docId}`);
      }
      return;
    }

    navigate(`/archive/incoming/${docId}`);
  } catch (err: unknown) {
    const status = (err as { response?: { status?: number } })?.response
      ?.status;
    if (status === 403) {
      Modal.warning({
        title: "Không có quyền truy cập",
        content:
          "Bạn không có quyền thực hiện hành động này. Vui lòng liên hệ Quản trị viên để được cấp quyền phù hợp.",
        okText: "Đã hiểu",
        centered: true,
      });
    } else {
      navigate(`/documents/${docId}`);
    }
  }
}
