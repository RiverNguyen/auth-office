export type SigningCoords = {
    page: number;
    x: number; // 0..1 (Top-Left)
    y: number; // 0..1 (Top-Left)
    w?: number; // width percent
    h?: number; // height percent
};

export type PdfAttachmentLite = {
    id: number;
    fileName: string;
    url: string;
};

export type SignedStampLite = {
    id: string;
    attachmentId: number;
    page: number;
    x: number;
    y: number;
    w?: number;
    h?: number;
    signedAt: string;
    signerName: string;
    type: 'INTERNAL' | 'INITIAL';
    src?: string;
    isDraft?: boolean;
    isCurrentUser?: boolean;
};

