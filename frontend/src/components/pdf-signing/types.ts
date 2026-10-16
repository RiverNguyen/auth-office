export type SignatureZoneType = "INTERNAL" | "INITIAL" | "APPROVAL";

export type SigningCoords = {
  page: number;
  x: number; // 0..1 (Top-Left)
  y: number; // 0..1 (Top-Left)
  w?: number; // width percent
  h?: number; // height percent
};

export type SignatureZone = {
  id: string;
  page: number;
  xPercent: number; // 0..1
  yPercent: number; // 0..1
  wPercent: number; // 0..1
  hPercent: number; // 0..1
  assigneeName?: string;
  signatureType?: SignatureZoneType;
  signerSequence?: number;
};

export type PdfAttachmentLite = {
  id: number;
  fileName: string;
  url: string;
  signatureZones?: SignatureZone[]; // Pre-defined zones for signing
  /** Tệp bổ sung khi ký — không bắt buộc đặt chữ ký. */
  isSupporting?: boolean;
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
  type: SignatureZoneType;
  src?: string;
  isDraft?: boolean;
  isCurrentUser?: boolean;
};
