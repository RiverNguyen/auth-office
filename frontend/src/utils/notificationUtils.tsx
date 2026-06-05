import { message } from 'antd';

type MessageNotifyOptions = {
    /** Tiêu đề ngắn đặt trước nội dung chính */
    title?: string;
    /** Gợi ý thêm (nối sau, cùng một toast) */
    hint?: string;
    duration?: number;
};

/** Lấy message từ response API (NestJS: string hoặc mảng) */
export function getApiErrorMessage(
    err: unknown,
    fallback = 'Thao tác thất bại',
): string {
    if (err && typeof err === 'object' && 'errorFields' in err) {
        return 'Vui lòng kiểm tra các trường bắt buộc';
    }
    const e = err as {
        response?: { data?: { message?: string | string[] } };
        message?: string;
    };
    const m = e?.response?.data?.message;
    if (Array.isArray(m)) {
        return m.filter(Boolean).join('. ');
    }
    if (typeof m === 'string' && m.trim()) {
        return m.trim();
    }
    if (
        typeof e?.message === 'string' &&
        e.message &&
        !/^Request failed/i.test(e.message)
    ) {
        return e.message;
    }
    return fallback;
}

/** Gợi ý khi không lưu được mẫu luồng trình ký */
export function workflowSaveErrorHint(apiMessage: string): string | undefined {
    if (/văn bản đang trong quá trình/i.test(apiMessage)) {
        return 'Có văn bản đang duyệt, ký hoặc ban hành dùng luồng này. Chờ các văn bản đó xong, sửa tại Admin → Luồng trình ký, hoặc chọn luồng khác.';
    }
    if (/403|Forbidden|quyền|permission/i.test(apiMessage)) {
        return 'Cần quyền quản lý luồng trình ký (WORKFLOW_MANAGE). Liên hệ quản trị nếu bạn cần sửa mẫu luồng.';
    }
    if (/Bước|assignee|người thực hiện|người xử lý/i.test(apiMessage)) {
        return 'Mở Sửa bước, chọn đủ người hoặc vai trò xử lý, rồi bấm Lưu bước trước khi thử lại.';
    }
    if (/Mã luồng|ít nhất 1 bước/i.test(apiMessage)) {
        return 'Kiểm tra mã luồng và danh sách bước trên trang Admin → Luồng trình ký.';
    }
    return undefined;
}

function normalizeNotifyText(text: unknown, fallback: string): string {
    if (Array.isArray(text)) {
        return text.filter(Boolean).join('. ');
    }
    if (typeof text === 'string' && text.trim()) {
        return text.trim();
    }
    if (text && typeof text === 'object') {
        return JSON.stringify(text);
    }
    return fallback;
}

/** Ghép các phần thành một dòng — giữ style message mặc định của Ant Design */
function joinMessageParts(...parts: (string | undefined)[]): string {
    return parts
        .map((p) => p?.trim())
        .filter(Boolean)
        .join(' — ');
}

type MessageType = 'success' | 'error' | 'info' | 'warning';

function showMessage(type: MessageType, content: string, duration = 4) {
    message[type]({ content, duration });
}

/**
 * Toast lỗi — cùng kiểu message (thanh giữa, icon tròn) như success trong app.
 */
export const showErrorNotification = (
    text: unknown,
    fallback = 'Thao tác thất bại',
    options?: MessageNotifyOptions,
) => {
    const rawText = normalizeNotifyText(text, fallback);
    const finalContent = options?.title
        ? joinMessageParts(options.title, rawText, options.hint)
        : joinMessageParts(rawText, options?.hint);

    showMessage('error', finalContent || fallback, options?.duration ?? 6);
};

export const showInfoNotification = (title: string, detail?: string) => {
    showMessage('info', joinMessageParts(title, detail), 4);
};

export const showSuccessNotification = (msg: string) => {
    showMessage('success', msg.trim(), 3);
};
