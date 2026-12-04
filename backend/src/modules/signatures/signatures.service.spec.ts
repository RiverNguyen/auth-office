import { Test, TestingModule } from '@nestjs/testing';
import { SignaturesService } from './signatures.service';
import { PrismaService } from '../../prisma/prisma.service';
import { SystemLogService } from '../system-log/system-log.service';
import { ApprovalsService } from '../approvals/approvals.service';
import { WorkflowStepMailService } from '../mailer/workflow-step-mail.service';
import { MailerService } from '../mailer/mailer.service';
import { MisaEsignService } from '../misa-esign/misa-esign.service';
import { BravoEmployeeService } from '../sync/bravo-employee.service';
import { NotFoundException } from '@nestjs/common';

describe('SignaturesService', () => {
  let service: SignaturesService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
      },
      document: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
      docSignature: {
        findMany: jest.fn(),
        create: jest.fn(),
        createMany: jest.fn(),
        deleteMany: jest.fn(),
        upsert: jest.fn(),
      },
      docAttachment: {
        findMany: jest.fn(),
        update: jest.fn(),
      },
      docApproval: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
      notification: {
        create: jest.fn(),
      },
      $transaction: jest.fn((arg) => {
        if (typeof arg === 'function') return arg(prisma);
        return Promise.all(arg);
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SignaturesService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: SystemLogService,
          useValue: { createLog: jest.fn().mockResolvedValue({}) },
        },
        {
          provide: ApprovalsService,
          useValue: {
            createApprovalForStep: jest.fn(),
            removeSiblingWaitingApprovalsInStep: jest.fn(),
            closePendingDelegateConfirmApprovals: jest.fn(),
          },
        },
        {
          provide: WorkflowStepMailService,
          useValue: {
            sendForWorkflowStep: jest.fn(),
          },
        },
        {
          provide: MailerService,
          useValue: {},
        },
        {
          provide: MisaEsignService,
          useValue: {
            finalizePadesPdf: jest.fn(),
          },
        },
        {
          provide: BravoEmployeeService,
          useValue: { displayName: jest.fn((u: string) => u) },
        },
      ],
    }).compile();

    service = module.get<SignaturesService>(SignaturesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getCoords', () => {
    it('should return signature coordinates and attachment statuses', async () => {
      const documentId = 123;
      const currentUsername = 'user1';

      // Mock document for getCoords
      prisma.document.findUnique.mockResolvedValue({
        id: documentId,
        DocAttachments: [
          { id: 10, fileName: 'file1.pdf' },
          { id: 11, fileName: 'file2.pdf' },
        ],
      });

      prisma.docSignature.findMany.mockResolvedValue([
        {
          id: 1,
          attachmentId: 10,
          page: 1,
          xPercent: 0.5,
          yPercent: 0.5,
          signatureType: 'INTERNAL',
          signerUsername: 'user1',
          isDraft: false,
          signedAt: new Date(),
          isCurrentUser: true,
        },
      ]);

      const result = await service.getCoords(documentId, currentUsername);

      expect(result).toBeDefined();
      expect(result.totalPdfCount).toBe(2);
      expect(result.signatures).toHaveLength(1);
      expect(result.attachments).toHaveLength(2);
    });
  });

  describe('saveDraft', () => {
    it('should throw NotFoundException if document does not exist', async () => {
      prisma.document.findUnique.mockResolvedValue(null);
      const dto = { signatures: [] };

      await expect(
        service.saveDraft(999, 'user1', 1, dto, '127.0.0.1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should save drafts if permitted', async () => {
      const documentId = 123;
      const username = 'user1';

      prisma.document.findUnique.mockResolvedValue({
        id: documentId,
        currentStep: 1,
        Workflow: {
          WorkflowSteps: [{ id: 50, stepOrder: 1, actionType: 'sign' }],
        },
        DocApprovals: [{ stepId: 50, approverUsername: username, status: 'waiting' }],
        DocAttachments: [{ id: 10, fileType: 'pdf', deletedAt: null }],
      });

      prisma.docAttachment.findMany.mockResolvedValue([
        { id: 10, fileType: 'pdf', deletedAt: null },
      ]);

      prisma.docSignature.create.mockResolvedValue({});

      const dto: any = {
        signatures: [
          {
            attachmentId: 10,
            coords: { page: 2, x: 0.1, y: 0.2, type: 'INTERNAL' },
          },
        ],
      };

      await service.saveDraft(documentId, username, 1, dto, '127.0.0.1');

      expect(prisma.docSignature.create).toHaveBeenCalled();
    });
  });
});
