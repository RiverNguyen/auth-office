export type PdfAttachment = {
    id: number;
    fileName: string;
    fileType: 'pdf';
    url: string;
};

export type MockSignDocument = {
    id: number;
    documentNumber: string;
    title: string;
    urgency: 'thuong' | 'khan' | 'hoa_toc';
    createdAt: string;
    creatorName: string;
    departmentName: string;
    attachments: PdfAttachment[];
    signatures: SignedStamp[];
};

export type SignCoords = {
    attachmentId: number;
    page: number;
    x: number; // 0..1
    y: number; // 0..1
    type: 'INTERNAL' | 'INITIAL';
};

export type SignedStamp = {
    id: string;
    attachmentId: number;
    page: number;
    x: number; // 0..1
    y: number; // 0..1
    signedAt: string;
    signerName: string;
    type: 'INTERNAL' | 'INITIAL';
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const SAMPLE_PDF_URL = '/mock/real-sample.pdf';

export async function mockGetSignDocument(id: number): Promise<MockSignDocument> {
    await sleep(350);
    return {
        id,
        documentNumber: `VB-${String(id).padStart(4, '0')}/2026`,
        title: 'Tờ trình về việc triển khai ký số PDF (Demo UI)',
        urgency: 'khan',
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
        creatorName: 'Nguyễn Văn A',
        departmentName: 'Phòng Hành chính',
        attachments: [
            { id: 101, fileName: 'VanBan_kyso_demo_01.pdf', fileType: 'pdf', url: SAMPLE_PDF_URL },
            { id: 102, fileName: 'PhuLuc_demo_02.pdf', fileType: 'pdf', url: SAMPLE_PDF_URL },
        ],
        signatures: [
            {
                id: 'stamp-101-1-prev',
                attachmentId: 101,
                page: 1,
                x: 0.15,
                y: 0.85,
                signedAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
                signerName: 'Lê Văn Trình',
                type: 'INITIAL',
            }
        ]
    };
}

export async function mockSignPdf(_docId: number, coords: SignCoords, signerName: string): Promise<SignedStamp> {
    await sleep(650);
    return {
        id: `stamp-${coords.attachmentId}-${coords.page}-${Date.now()}`,
        attachmentId: coords.attachmentId,
        page: coords.page,
        x: Math.min(0.98, Math.max(0.02, coords.x)),
        y: Math.min(0.98, Math.max(0.02, coords.y)),
        signedAt: new Date().toISOString(),
        signerName,
        type: coords.type,
    };
}

