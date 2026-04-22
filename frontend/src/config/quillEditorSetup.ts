import Quill from 'quill';

/** Phông chữ (value = class suffix ql-font-<value>) */
export const QUILL_FONT_WHITELIST = [
    'arial',
    'times-new-roman',
    'calibri',
    'roboto',
    'tahoma',
    'verdana',
    'georgia',
    'garamond',
    'palatino',
    'courier-new',
    'helvetica',
    'segoe-ui',
    'inter',
    'open-sans',
    'noto-sans',
    'ibm-plex-sans',
] as const;

/** Cỡ chữ (inline style) */
export const QUILL_SIZE_WHITELIST = [
    '8px',
    '9px',
    '10px',
    '11px',
    '12px',
    '13px',
    '14px',
    '15px',
    '16px',
    '18px',
    '20px',
    '22px',
    '24px',
    '28px',
    '32px',
    '36px',
    '40px',
    '48px',
    '56px',
    '72px',
] as const;

/** Giãn dòng (block style) */
export const QUILL_LINE_HEIGHT_WHITELIST = [
    '1',
    '1.15',
    '1.5',
    '2',
    '2.5',
    '3',
] as const;

/** Đăng ký whitelist font/size cho Quill (Create/Edit VB). */
export function registerQuillFormatsOnce(): void {
    if (typeof window === 'undefined') return;
    try {
        const Font = Quill.import('formats/font') as { whitelist: string[] };
        Font.whitelist = [...QUILL_FONT_WHITELIST];
        Quill.register(Font, true);

        const Size = Quill.import('attributors/style/size') as { whitelist: string[] };
        Size.whitelist = [...QUILL_SIZE_WHITELIST];
        Quill.register(Size, true);

        const Parchment = Quill.import('parchment') as any;
        const LineHeightStyle = new Parchment.Attributor.Style('lineheight', 'line-height', {
            scope: Parchment.Scope.BLOCK,
            whitelist: [...QUILL_LINE_HEIGHT_WHITELIST],
        });
        Quill.register(LineHeightStyle, true);

        // Register HTML tags that Quill should preserve (for table support)
        // This allows <table>, <tr>, <td>, <tbody> to be kept in Quill's DOM
        const Tags = ['TABLE', 'TBODY', 'TR', 'TD', 'TH'];
        Tags.forEach((tag) => {
            try {
                const RegisteredTag = Parchment.query(tag);
                if (RegisteredTag) {
                    Quill.register(RegisteredTag, true);
                } else {
                    // Create a simple HTML embed for the tag
                    const TagBlot = class extends Parchment.Container {
                        static blotName = tag.toLowerCase();
                        static tagName = tag;
                        static allowedChildren = true;
                    };
                    Quill.register(TagBlot, true);
                }
            } catch {
                // Tag might already be registered
            }
        });

        console.log('[Quill Setup] Table tags registered');

    } catch {
        /* HMR / đăng ký trùng */
    }
}
