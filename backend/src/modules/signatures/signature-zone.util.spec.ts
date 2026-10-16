import {
  attachmentRequiresInternalSign,
  attachmentRequiresInitialSign,
  attachmentRequiresApprovalSign,
  getInternalSignRequiredAttachmentIds,
  getInitialSignRequiredAttachmentIds,
  parseAttachmentSignatureZones,
  resolveRequiredAttachmentIdsWithFallback,
  resolveSignerSequence,
} from './signature-zone.util';

describe('signature-zone.util', () => {
  const withInternalZone = {
    id: 1,
    signatureZones: [{ assigneeName: 'Ký nội bộ', page: 1 }],
  };
  const withInitialZone = {
    id: 2,
    signatureZones: [{ assigneeName: 'Ký nháy 1', page: 1 }],
  };
  const referenceOnly = {
    id: 3,
    signatureZones: [],
  };

  it('requires internal sign only for files with non-initial zones', () => {
    expect(getInternalSignRequiredAttachmentIds([withInternalZone, referenceOnly])).toEqual([1]);
  });

  it('requires initial sign only for files with initial zones', () => {
    expect(getInitialSignRequiredAttachmentIds([withInitialZone, withInternalZone])).toEqual([2]);
  });

  it('keeps internal zones when signer sequence filter would remove them all', () => {
    const attachment = {
      id: 4,
      signatureZones: [{ assigneeName: 'Ký nội bộ 2', page: 1 }],
    };
    expect(attachmentRequiresInternalSign(attachment, 2)).toBe(true);
    expect(attachmentRequiresInternalSign(attachment, 1)).toBe(true);
  });

  it('detects internal zones via signatureType', () => {
    const attachment = {
      id: 5,
      signatureZones: [{ signatureType: 'INTERNAL', page: 1 }],
    };
    expect(attachmentRequiresInternalSign(attachment, 1)).toBe(true);
  });

  it('parses nested zones payload', () => {
    const attachment = {
      id: 6,
      signatureZones: {
        zones: [{ assigneeName: 'Ký nội bộ', page: 1 }],
      },
    };
    expect(parseAttachmentSignatureZones(attachment.signatureZones)).toHaveLength(1);
    expect(attachmentRequiresInternalSign(attachment, 1)).toBe(true);
  });

  it('keeps unnamed internal zones for every signer', () => {
    const attachment = {
      id: 7,
      signatureZones: [{ assigneeName: 'Vùng ký', page: 1 }],
    };
    expect(attachmentRequiresInternalSign(attachment, 1)).toBe(true);
    expect(attachmentRequiresInternalSign(attachment, 2)).toBe(true);
  });

  it('resolves signer sequence from active workflow steps', () => {
    const steps = [
      { id: 10, actionType: 'review' },
      { id: 20, actionType: 'sign' },
    ];
    expect(resolveSignerSequence(steps, 20)).toBe(2);
    expect(resolveSignerSequence(steps, 10)).toBe(1);
  });

  it('filters initial zones by signer sequence', () => {
    const attachment = {
      id: 8,
      signatureZones: [{ assigneeName: 'Ký nháy 2', page: 1 }],
    };
    expect(attachmentRequiresInitialSign(attachment, 2)).toBe(true);
    expect(attachmentRequiresInitialSign(attachment, 1)).toBe(false);
  });

  it('does not require sign step for initial-only zones', () => {
    const attachment = {
      id: 9,
      signatureZones: [{ assigneeName: 'Ký nháy 1', page: 1 }],
    };
    expect(attachmentRequiresInternalSign(attachment, 1)).toBe(false);
  });

  it('requires approval sign for approval zones', () => {
    const attachment = {
      id: 10,
      signatureZones: [{ assigneeName: 'Ký duyệt 1', page: 1 }],
    };
    expect(attachmentRequiresApprovalSign(attachment, 1)).toBe(true);
    expect(attachmentRequiresInternalSign(attachment, 1)).toBe(false);
  });

  it('falls back to all presentation PDFs when no matching zones', () => {
    const attachments = [
      { id: 1, signatureZones: [], isSupporting: false, fileType: 'pdf' },
      { id: 2, signatureZones: [], isSupporting: true, fileType: 'pdf' },
      {
        id: 3,
        signatureZones: [{ assigneeName: 'Ký duyệt 1', page: 1 }],
        isSupporting: false,
        fileType: 'pdf',
      },
    ];
    expect(
      resolveRequiredAttachmentIdsWithFallback({
        attachments,
        signKind: 'approval',
        signerSequence: 2,
      }),
    ).toEqual([1, 3]);
    expect(
      resolveRequiredAttachmentIdsWithFallback({
        attachments,
        signKind: 'approval',
        signerSequence: 1,
      }),
    ).toEqual([3]);
  });

  it('never requires signing for isSupporting attachments even when zones match empty', () => {
    const attachments = [
      { id: 11, signatureZones: [], isSupporting: true, fileType: 'pdf' },
    ];
    expect(
      resolveRequiredAttachmentIdsWithFallback({
        attachments,
        signKind: 'approval',
        signerSequence: 1,
      }),
    ).toEqual([]);
  });

  it('treats isSupporting+zones as presentation (false positive backfill)', () => {
    const attachments = [
      {
        id: 12,
        signatureZones: [{ assigneeName: 'Ký duyệt 1', page: 1 }],
        isSupporting: true,
        fileType: 'pdf',
      },
      { id: 13, signatureZones: [], isSupporting: true, fileType: 'pdf' },
    ];
    expect(
      resolveRequiredAttachmentIdsWithFallback({
        attachments,
        signKind: 'approval',
        signerSequence: 2,
      }),
    ).toEqual([12]);
  });
});
