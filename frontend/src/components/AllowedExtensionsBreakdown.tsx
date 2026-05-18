import React, { useMemo } from 'react';
import { categorizeAllowedExts, formatExtList } from '@/utils/allowedFileExtensions';

type Props = { value?: string };

const rowStyle: React.CSSProperties = {
    display: 'flex',
    gap: 8,
    alignItems: 'flex-start',
    fontSize: 12,
    lineHeight: 1.5,
    marginBottom: 6,
};

const labelStyle: React.CSSProperties = {
    flex: '0 0 168px',
    fontWeight: 600,
    color: 'var(--gray-700)',
};

const valueStyle: React.CSSProperties = {
    flex: 1,
    color: 'var(--gray-600)',
    wordBreak: 'break-word',
};

const BreakdownRow: React.FC<{ label: string; exts: string[]; hint?: string }> = ({ label, exts, hint }) => (
    <div style={rowStyle}>
        <span style={labelStyle}>{label}</span>
        <span style={valueStyle}>
            <span>{formatExtList(exts)}</span>
            {hint ? (
                <span style={{ display: 'block', fontSize: 11, color: 'var(--gray-500)', marginTop: 2 }}>{hint}</span>
            ) : null}
        </span>
    </div>
);

const AllowedExtensionsBreakdown: React.FC<Props> = ({ value }) => {
    const cats = useMemo(() => categorizeAllowedExts(value), [value]);

    return (
        <div
            style={{
                marginTop: 8,
                padding: '12px 14px',
                borderRadius: 'var(--r-md)',
                border: '1px solid var(--border-light)',
                background: 'var(--gray-50)',
            }}
        >
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-800)', marginBottom: 8 }}>
                Phân loại theo mục đích sử dụng (đang bật)
            </div>
            <BreakdownRow
                label="📄 Văn bản trình ký (PDF)"
                exts={cats.signingDocuments}
                hint="Tải file đính kèm khi tạo/sửa văn bản"
            />
            <BreakdownRow
                label="📝 Biểu mẫu Word (template)"
                exts={cats.templates}
                hint="Tải file .doc/.docx làm mẫu loại văn bản"
            />
            <BreakdownRow
                label="📊 Bảng tính Office"
                exts={cats.spreadsheets}
                hint="Định dạng bổ sung (nếu có trong danh sách)"
            />
            <BreakdownRow
                label="🖼️ Ảnh đại diện & logo"
                exts={cats.avatarImages}
                hint="Hồ sơ, cài đặt công ty — hỗ trợ tối đa: jpg, jpeg, png, gif, svg, webp"
            />
            <BreakdownRow
                label="✍️ Ảnh chữ ký"
                exts={cats.signatureImages}
                hint="Hồ sơ cá nhân, MISA eSign — hỗ trợ tối đa: png, jpg, jpeg, webp"
            />
            {cats.other.length > 0 ? <BreakdownRow label="📎 Khác" exts={cats.other} /> : null}
        </div>
    );
};

export default AllowedExtensionsBreakdown;
