import {
  containsIns,
  equalsIns,
  jsonArrayContains,
} from '../../utils/prisma-db.util';
import { isCompanyWideDocumentAdminUsername } from '../../utils/personal-document-scope.util';
import { jsonInput } from '../../utils/prisma-json.util';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { QueryDocumentDto } from './dto/query-document.dto';
import { RecallDocumentDto } from './dto/recall-document.dto';
import { ExtendDeadlineDto } from './dto/extend-deadline.dto';
import { SystemLogService } from '../system-log/system-log.service';
import { DepartmentsService } from '../departments/departments.service';
import { basename, extname, join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import { copyFile, readFile, stat, writeFile } from 'fs/promises';
import { randomBytes } from 'crypto';
import { promisify } from 'util';
import puppeteer from 'puppeteer';
import pdfParse from 'pdf-parse';
import JSZip from 'jszip';
import {
  decodeUploadedFileName,
  maybeFixMojibakeFileName,
} from '../../utils/upload-filename.util';
import {
  getDocumentStepInitialSignOverrides,
  resolveSigningStatusKey,
} from '../workflows/workflow-step-signing.util';
import {
  findNextWorkflowStepForSubmitter,
  loadSubmitterStepFilterContext,
  shouldSkipWorkflowStepForSubmitter,
} from '../workflows/workflow-submitter-steps.util';
import {
  findUserInDepartmentByRole,
  resolveDepartmentHeadUserId,
  resolveUserBravoDepartmentIds,
  resolveUserDepartmentId,
  resolveUsernameByPositionId,
} from '../../utils/user-org.util';
import { SupplierUsersRepository } from '../sync/supplier-users.repository';
import {
  onlyOfficeAuthHeaders,
  withOnlyOfficeToken,
} from '../../utils/onlyoffice-jwt.util';
import { ApprovalsService, STATUS_MAP } from '../approvals/approvals.service';
import { PublishingService } from '../publishing/publishing.service';
import { MailerService } from '../mailer/mailer.service';
import { buildSigningEmail } from '../mailer/signing-email.template';
import { isValidInternalEmailRecipient } from '../../utils/email-recipient.util';
import { buildDocumentEmailSubject } from '../../utils/email-subject.util';
import { parseNumberArray } from '../../utils/json-array.util';
import { BravoEmployeeService } from '../sync/bravo-employee.service';
import { buildRevertSignedAttachmentOps } from './revert-signed-attachments.util';
import { mobileTypeForStep } from '../notifications/mobile-notification.mapper';

const STEP_ACTION_PERMISSION_MAP: Record<string, string | null> = {
  submit: null,
  review: 'DOC_APPROVE',
  approve: 'DOC_SIGN',
  initial_sign: 'DOC_SIGN',
  sign: 'DOC_SIGN',
  publish: 'DOC_PUBLISH',
};

const OFFICE_TEMPLATE_DIR = join(process.cwd(), 'uploads', 'office-templates');
const OFFICE_DRAFT_DIR = join(process.cwd(), 'uploads', 'office-drafts');
const libreOffice = require('libreoffice-convert');
const libreOfficeConvertAsync = promisify(libreOffice.convertWithOptions);

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly systemLog: SystemLogService,
    private readonly departments: DepartmentsService,
    private readonly approvalsService: ApprovalsService,
    private readonly publishingService: PublishingService,
    private readonly mailer: MailerService,
    private readonly bravoEmployees: BravoEmployeeService,
    private readonly supplierUsers: SupplierUsersRepository,
  ) {}

  private async generateDocumentNumberByRule(
    branchId: number,
    documentTypeId: number,
    createdByUsername: string,
    hints?: {
      departmentName?: string | null;
      bravoDepartmentId?: number | null;
    },
  ): Promise<string> {
    const documentType = await this.prisma.documentType.findUnique({
      where: { id: documentTypeId },
      select: { code: true, branchId: true },
    });

    if (!documentType) {
      throw new BadRequestException('Loại văn bản không tồn tại');
    }

    const unitCode = await this.departments.resolveUserUnitCode(
      createdByUsername,
      hints,
    );
    if (!unitCode) {
      throw new BadRequestException(
        'Không tìm thấy mã phòng ban của người tạo để sinh số hiệu',
      );
    }

    const year = new Date().getFullYear();
    const startOfYear = new Date(year, 0, 1);
    const startOfNextYear = new Date(year + 1, 0, 1);
    const docTypeCode = String(documentType.code || '')
      .trim()
      .toUpperCase();

    if (!docTypeCode) {
      throw new BadRequestException(
        'Loại văn bản chưa có mã. Vui lòng cấu hình mã loại văn bản.',
      );
    }

    const prefix = `${docTypeCode}/${year}/${unitCode}/`;
    const rows = await this.prisma.document.findMany({
      where: {
        branchId,
        createdAt: { gte: startOfYear, lt: startOfNextYear },
        documentNumber: { startsWith: prefix },
      },
      select: { documentNumber: true },
    });

    let maxSeq = 0;
    for (const row of rows) {
      const raw = String(row.documentNumber || '');
      const suffix = raw.slice(prefix.length);
      if (/^\d+$/.test(suffix)) {
        maxSeq = Math.max(maxSeq, Number(suffix));
      }
    }

    const nextSeq = String(maxSeq + 1).padStart(3, '0');
    return `${prefix}${nextSeq}`;
  }

  previewDocumentNumber(params: {
    branchId: number;
    documentTypeId: number;
    username: string;
    departmentName?: string | null;
    bravoDepartmentId?: number | null;
  }) {
    return this.generateDocumentNumberByRule(
      params.branchId,
      params.documentTypeId,
      params.username,
      {
        departmentName: params.departmentName,
        bravoDepartmentId: params.bravoDepartmentId,
      },
    );
  }

  private publicBaseUrl() {
    return (
      process.env.PUBLIC_BASE_URL ||
      process.env.BACKEND_PUBLIC_URL ||
      'http://host.docker.internal:4000'
    ).replace(/\/+$/, '');
  }

  private documentServerUrl() {
    return (
      process.env.ONLYOFFICE_DOCUMENT_SERVER_URL || 'http://localhost:8080'
    ).replace(/\/+$/, '');
  }

  private commandServiceUrl() {
    return (
      process.env.ONLYOFFICE_INTERNAL_URL ||
      process.env.ONLYOFFICE_DOCUMENT_SERVER_URL ||
      'http://localhost:8080'
    ).replace(/\/+$/, '');
  }

  private async convertDocxToPdfWithOnlyOffice(params: {
    key: string;
    title: string;
    docxUrl: string;
  }): Promise<Buffer> {
    const conversionKey = `${params.key}-${Date.now()}-${randomBytes(
      3,
    ).toString('hex')}`.replace(/[^0-9a-zA-Z_-]/g, '-');
    const payload = withOnlyOfficeToken({
      async: false,
      filetype: 'docx',
      key: conversionKey,
      outputtype: 'pdf',
      title: params.title,
      url: params.docxUrl,
    });
    const converterUrl = `${this.commandServiceUrl()}/converter?shardkey=${encodeURIComponent(
      conversionKey,
    )}`;

    const response = await fetch(converterUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...onlyOfficeAuthHeaders(payload),
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const result = (await response.json()) as {
      endConvert?: boolean;
      error?: number;
      fileUrl?: string;
    };
    if (result.error != null) {
      throw new Error(`ONLYOFFICE converter error ${result.error}`);
    }
    if (!result.endConvert || !result.fileUrl) {
      throw new Error('ONLYOFFICE converter chưa trả về file PDF');
    }

    const pdfResponse = await fetch(result.fileUrl);
    if (!pdfResponse.ok) {
      throw new Error(
        `Không tải được PDF từ ONLYOFFICE: HTTP ${pdfResponse.status}`,
      );
    }

    const arrayBuffer = await pdfResponse.arrayBuffer();
    const pdfBuffer = Buffer.from(arrayBuffer);
    if (!pdfBuffer.length) {
      throw new Error('ONLYOFFICE trả về PDF rỗng');
    }
    return pdfBuffer;
  }

  private async convertDocxToPdfWithLibreOffice(params: {
    key: string;
    docxBuffer: Buffer;
  }): Promise<Buffer> {
    const sofficeBinary = process.env.SOFFICE_BINARY?.trim();
    return (await libreOfficeConvertAsync(params.docxBuffer, 'pdf', undefined, {
      fileName: `${params.key}.docx`,
      sofficeBinaryPaths: sofficeBinary ? [sofficeBinary] : [],
    })) as Buffer;
  }

  private assertOfficeDraftKey(key: string) {
    if (!/^[a-zA-Z0-9_-]+$/.test(key)) {
      throw new BadRequestException('Khóa file ONLYOFFICE không hợp lệ');
    }
    return key;
  }

  private officeDraftPath(key: string) {
    return join(OFFICE_DRAFT_DIR, `${this.assertOfficeDraftKey(key)}.docx`);
  }

  private async fillCurrentDateInDocx(filePath: string) {
    const now = new Date();
    const day = String(now.getDate());
    const month = String(now.getMonth() + 1);
    const year = String(now.getFullYear());
    const fullDateText = `ngày ${day} tháng ${month} năm ${year}`;

    const zip = await JSZip.loadAsync(await readFile(filePath));
    const xmlPaths = Object.keys(zip.files).filter(
      (path) => path.startsWith('word/') && path.endsWith('.xml'),
    );
    let changed = false;

    for (const xmlPath of xmlPaths) {
      const file = zip.file(xmlPath);
      if (!file) continue;

      const xml = await file.async('string');
      const nextXml = xml
        .replace(
          /ngày\s*(?:\.{2,}|…|_+)\s*tháng\s*(?:\.{2,}|…|_+)\s*năm\s*(?:\d{4}|\.{2,}|…|_+)/gi,
          fullDateText,
        )
        .replace(/\{\{\s*ngay\s*\}\}|\{\s*ngay\s*\}/gi, day)
        .replace(/\{\{\s*ngày\s*\}\}|\{\s*ngày\s*\}/gi, day)
        .replace(/\{\{\s*thang\s*\}\}|\{\s*thang\s*\}/gi, month)
        .replace(/\{\{\s*tháng\s*\}\}|\{\s*tháng\s*\}/gi, month)
        .replace(/\{\{\s*nam\s*\}\}|\{\s*nam\s*\}/gi, year)
        .replace(/\{\{\s*năm\s*\}\}|\{\s*năm\s*\}/gi, year);

      if (nextXml !== xml) {
        zip.file(xmlPath, nextXml);
        changed = true;
      }
    }

    if (!changed) return;
    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    await writeFile(filePath, buffer);
  }

  private escapeDocxText(value: string) {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  private decodeDocxText(value: string) {
    return value
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
  }

  private replaceParagraphText(
    xml: string,
    shouldReplace: (text: string) => string | null,
  ) {
    return xml.replace(/<w:p[\s\S]*?<\/w:p>/g, (paragraph) => {
      const textMatches = [
        ...paragraph.matchAll(/<w:t([^>]*)>([\s\S]*?)<\/w:t>/g),
      ];
      if (textMatches.length === 0) return paragraph;

      const fullText = textMatches
        .map((match) => this.decodeDocxText(match[2] ?? ''))
        .join('');
      const nextText = shouldReplace(fullText);
      if (nextText === null || nextText === fullText) return paragraph;

      let replacedFirstText = false;
      return paragraph.replace(
        /<w:t([^>]*)>([\s\S]*?)<\/w:t>/g,
        (_match, attrs) => {
          if (!replacedFirstText) {
            replacedFirstText = true;
            return `<w:t${attrs}>${this.escapeDocxText(nextText)}</w:t>`;
          }
          return `<w:t${attrs}></w:t>`;
        },
      );
    });
  }

  private async fillDocumentNumberInDocx(
    filePath: string,
    documentNumber?: string | null,
  ) {
    const value = String(documentNumber ?? '').trim();
    if (!value) return;

    const zip = await JSZip.loadAsync(await readFile(filePath));
    const xmlPaths = Object.keys(zip.files).filter(
      (path) => path.startsWith('word/') && path.endsWith('.xml'),
    );
    let changed = false;

    for (const xmlPath of xmlPaths) {
      const file = zip.file(xmlPath);
      if (!file) continue;

      const xml = await file.async('string');
      const nextXml = this.replaceParagraphText(xml, (text) => {
        const withPlaceholders = text.replace(
          /\{\{\s*(?:so[_\s-]*hieu|số[_\s-]*hiệu|document[_\s-]*number)\s*\}\}|\{\s*(?:so[_\s-]*hieu|số[_\s-]*hiệu|document[_\s-]*number)\s*\}/gi,
          value,
        );
        if (withPlaceholders !== text) return withPlaceholders;

        const numberPlaceholder = String.raw`(?:[.]{2,}|…{1,}|_{2,})`;
        if (!new RegExp(numberPlaceholder).test(text)) return null;
        if (/số\s*:/i.test(text)) {
          return text.replace(
            new RegExp(
              String.raw`(số\s*:\s*)${numberPlaceholder}(\s*\/\s*[^\s,)]+)?`,
              'i',
            ),
            (_match, prefix, suffix = '') => {
              if (suffix && value.includes('/')) return `${prefix}${value}`;
              return `${prefix}${value}${suffix}`;
            },
          );
        }

        if (
          new RegExp(String.raw`\bsố\s*${numberPlaceholder}`, 'i').test(text)
        ) {
          return text.replace(
            new RegExp(
              String.raw`(\bsố\s*)${numberPlaceholder}(\s*\/\s*[^\s,)]+)?`,
              'i',
            ),
            (_match, prefix, suffix = '') => {
              if (suffix && value.includes('/')) return `${prefix}${value}`;
              return `${prefix}${value}${suffix}`;
            },
          );
        }

        return null;
      });

      if (nextXml !== xml) {
        zip.file(xmlPath, nextXml);
        changed = true;
      }
    }

    if (!changed) return;
    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    await writeFile(filePath, buffer);
  }

  private async resolveOfficeDraftDocumentNumber(params: {
    branchId: number;
    documentTypeId?: number;
    documentNumber?: string;
    user: {
      sub: string;
      departmentName?: string | null;
    };
  }) {
    const manualNumber = String(params.documentNumber ?? '').trim();
    if (manualNumber) return manualNumber;
    const documentTypeId = Number(params.documentTypeId);
    if (!Number.isFinite(documentTypeId) || documentTypeId <= 0) return '';
    return this.generateDocumentNumberByRule(
      params.branchId,
      documentTypeId,
      params.user.sub,
      { departmentName: params.user.departmentName },
    );
  }

  private async writeBlankDocx(filePath: string) {
    const zip = new JSZip();
    zip.file(
      '[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
    );
    zip.folder('_rels')?.file(
      '.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
    );
    zip.folder('word')?.file(
      'document.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t></w:t></w:r></w:p>
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`,
    );

    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    await writeFile(filePath, buffer);
  }

  private buildOfficeDraftConfig(params: {
    key: string;
    fileStatMtimeMs: number;
    title: string;
    user: { sub: string; username?: string };
  }) {
    const baseUrl = this.publicBaseUrl();
    return withOnlyOfficeToken({
      type: 'desktop',
      documentType: 'word',
      width: '100%',
      height: '100%',
      document: {
        fileType: 'docx',
        key: `${params.key}-${params.fileStatMtimeMs}`.replace(
          /[^0-9a-zA-Z-]/g,
          '-',
        ),
        title: params.title,
        url: `${baseUrl}/uploads/office-drafts/${params.key}.docx`,
      },
      editorConfig: {
        mode: 'edit',
        lang: 'vi',
        callbackUrl: `${baseUrl}/api/v1/documents/office-draft/${params.key}/callback`,
        user: {
          id: String(params.user.sub),
          name: params.user.username ?? 'E-Office',
        },
        customization: {
          autosave: true,
          forcesave: true,
          compactToolbar: false,
        },
      },
    });
  }

  async createOfficeDraft(params: {
    documentTypeId: number;
    branchId: number;
    documentNumber?: string;
    title?: string;
    user: { sub: string; username?: string };
  }) {
    if (!Number.isFinite(params.documentTypeId) || params.documentTypeId <= 0) {
      throw new BadRequestException('Vui lòng chọn loại văn bản');
    }

    const templatePath = join(
      OFFICE_TEMPLATE_DIR,
      `document-type-${params.documentTypeId}.docx`,
    );
    if (!existsSync(templatePath)) {
      throw new NotFoundException(
        'Loại văn bản này chưa có biểu mẫu DOCX ONLYOFFICE',
      );
    }

    if (!existsSync(OFFICE_DRAFT_DIR))
      mkdirSync(OFFICE_DRAFT_DIR, { recursive: true });
    const key = `doc-draft-${params.user.sub}-${Date.now()}-${randomBytes(6).toString('hex')}`;
    const draftPath = this.officeDraftPath(key);
    await copyFile(templatePath, draftPath);
    await this.fillCurrentDateInDocx(draftPath);
    await this.fillDocumentNumberInDocx(
      draftPath,
      await this.resolveOfficeDraftDocumentNumber({
        branchId: params.branchId,
        documentTypeId: params.documentTypeId,
        documentNumber: params.documentNumber,
        user: params.user,
      }),
    );
    const fileStat = await stat(draftPath);
    const title = `${params.title?.trim() || 'Van-ban-nhap'}.docx`;
    const config = this.buildOfficeDraftConfig({
      key,
      fileStatMtimeMs: fileStat.mtimeMs,
      title,
      user: params.user,
    });

    return {
      officeDraftKey: key,
      documentServerUrl: this.documentServerUrl(),
      config,
    };
  }

  async createBlankOfficeDraft(params: {
    branchId: number;
    documentTypeId?: number;
    documentNumber?: string;
    title?: string;
    user: { sub: string; username?: string };
  }) {
    if (!existsSync(OFFICE_DRAFT_DIR))
      mkdirSync(OFFICE_DRAFT_DIR, { recursive: true });
    const key = `doc-draft-${params.user.sub}-${Date.now()}-${randomBytes(6).toString('hex')}`;
    const draftPath = this.officeDraftPath(key);
    await this.writeBlankDocx(draftPath);
    await this.fillDocumentNumberInDocx(
      draftPath,
      await this.resolveOfficeDraftDocumentNumber({
        branchId: params.branchId,
        documentTypeId: params.documentTypeId,
        documentNumber: params.documentNumber,
        user: params.user,
      }),
    );
    const fileStat = await stat(draftPath);
    const title = `${params.title?.trim() || 'Van-ban-nhap'}.docx`;
    const config = this.buildOfficeDraftConfig({
      key,
      fileStatMtimeMs: fileStat.mtimeMs,
      title,
      user: params.user,
    });

    return {
      officeDraftKey: key,
      documentServerUrl: this.documentServerUrl(),
      config,
    };
  }

  async createOfficeDraftFromUpload(params: {
    filePath: string;
    originalName?: string;
    branchId: number;
    documentTypeId?: number;
    documentNumber?: string;
    title?: string;
    user: { sub: string; username?: string };
  }) {
    if (!params.filePath || !existsSync(params.filePath)) {
      throw new BadRequestException('Vui lòng tải lên file DOCX');
    }

    if (!existsSync(OFFICE_DRAFT_DIR))
      mkdirSync(OFFICE_DRAFT_DIR, { recursive: true });
    const key = `doc-draft-${params.user.sub}-${Date.now()}-${randomBytes(6).toString('hex')}`;
    const draftPath = this.officeDraftPath(key);
    await copyFile(params.filePath, draftPath);
    await this.fillCurrentDateInDocx(draftPath);
    await this.fillDocumentNumberInDocx(
      draftPath,
      await this.resolveOfficeDraftDocumentNumber({
        branchId: params.branchId,
        documentTypeId: params.documentTypeId,
        documentNumber: params.documentNumber,
        user: params.user,
      }),
    );
    const fileStat = await stat(draftPath);
    const sourceTitle =
      params.title?.trim() || params.originalName || 'Van-ban-nhap.docx';
    const title = `${basename(sourceTitle, '.docx')}.docx`;
    const config = this.buildOfficeDraftConfig({
      key,
      fileStatMtimeMs: fileStat.mtimeMs,
      title,
      user: params.user,
    });

    return {
      officeDraftKey: key,
      documentServerUrl: this.documentServerUrl(),
      config,
    };
  }

  async createOfficeDraftFromDocument(params: {
    documentId: number;
    title?: string;
    user: { sub: string; username?: string };
  }) {
    const doc = await this.prisma.document.findUnique({
      where: { id: params.documentId },
      include: {
        DocAttachments: {
          where: { deletedAt: null, fileType: 'docx' },
          orderBy: { id: 'desc' },
          take: 1,
        },
      },
    });
    if (!doc)
      throw new NotFoundException(`Document #${params.documentId} not found`);

    const latestDocx = doc.DocAttachments?.[0];
    const sourcePath = latestDocx?.filePath
      ? join(process.cwd(), latestDocx.filePath.replace(/^\/+/, ''))
      : join(OFFICE_TEMPLATE_DIR, `document-type-${doc.documentTypeId}.docx`);

    if (!existsSync(sourcePath)) {
      throw new NotFoundException(
        'Văn bản này chưa có file DOCX hoặc biểu mẫu DOCX ONLYOFFICE',
      );
    }

    if (!existsSync(OFFICE_DRAFT_DIR))
      mkdirSync(OFFICE_DRAFT_DIR, { recursive: true });
    const key = `doc-draft-${params.user.sub}-${Date.now()}-${randomBytes(6).toString('hex')}`;
    const draftPath = this.officeDraftPath(key);
    await copyFile(sourcePath, draftPath);
    const fileStat = await stat(draftPath);
    const baseUrl = this.publicBaseUrl();
    const title = `${params.title?.trim() || doc.title || 'Van-ban-nhap'}.docx`;

    const config = withOnlyOfficeToken({
      type: 'desktop',
      documentType: 'word',
      width: '100%',
      height: '100%',
      document: {
        fileType: 'docx',
        key: `${key}-${fileStat.mtimeMs}`.replace(/[^0-9a-zA-Z-]/g, '-'),
        title,
        url: `${baseUrl}/uploads/office-drafts/${key}.docx`,
      },
      editorConfig: {
        mode: 'edit',
        lang: 'vi',
        callbackUrl: `${baseUrl}/api/v1/documents/office-draft/${key}/callback`,
        user: {
          id: String(params.user.sub),
          name: params.user.username ?? 'E-Office',
        },
        customization: {
          autosave: true,
          forcesave: true,
          compactToolbar: false,
        },
      },
    });

    return {
      officeDraftKey: key,
      documentServerUrl: this.documentServerUrl(),
      config,
    };
  }

  async handleOfficeDraftCallback(key: string, body: any) {
    this.assertOfficeDraftKey(key);
    if (![2, 6].includes(Number(body?.status))) return { error: 0 };
    if (!body?.url) return { error: 1 };
    const response = await fetch(body.url);
    if (!response.ok) return { error: 1 };
    if (!existsSync(OFFICE_DRAFT_DIR))
      mkdirSync(OFFICE_DRAFT_DIR, { recursive: true });
    await writeFile(
      this.officeDraftPath(key),
      Buffer.from(await response.arrayBuffer()),
    );
    return { error: 0 };
  }

  async forceSaveOfficeDraft(params: {
    officeDraftKey: string;
    documentKey?: string;
    waitMs?: number;
  }) {
    const key = this.assertOfficeDraftKey(
      String(params.officeDraftKey ?? '').trim(),
    );
    const draftPath = this.officeDraftPath(key);
    if (!existsSync(draftPath)) {
      throw new NotFoundException('Không tìm thấy file DOCX nháp ONLYOFFICE');
    }

    const before = await stat(draftPath);
    const documentKey = String(params.documentKey ?? '').trim();
    const commandKey =
      documentKey || `${key}-${before.mtimeMs}`.replace(/[^0-9a-zA-Z-]/g, '-');
    const payload = withOnlyOfficeToken({ c: 'forcesave', key: commandKey });
    const response = await fetch(
      `${this.commandServiceUrl()}/coauthoring/CommandService.ashx`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...onlyOfficeAuthHeaders(payload),
        },
        body: JSON.stringify(payload),
      },
    );

    if (!response.ok) {
      return {
        success: false,
        error: response.status,
        message: 'Không gửi được yêu cầu lưu tới ONLYOFFICE',
      };
    }

    const result = await response.json().catch(() => ({}));
    const error = Number(result?.error ?? 0);
    if (error !== 0) {
      return {
        success: false,
        error,
        message: 'ONLYOFFICE chưa lưu được file hiện tại',
      };
    }

    const deadline = Date.now() + (params.waitMs ?? 8000);
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      const current = await stat(draftPath);
      if (current.mtimeMs > before.mtimeMs) {
        return { success: true, saved: true };
      }
    }

    return {
      success: true,
      saved: false,
      message: 'Đã yêu cầu ONLYOFFICE lưu, nhưng chưa nhận callback mới',
    };
  }

  private async attachOfficeDraftToDocument(params: {
    documentId: number;
    branchId: number;
    username: string;
    officeDraftKey?: string;
    title?: string;
  }) {
    const key = String(params.officeDraftKey ?? '').trim();
    if (!key) return;
    const sourcePath = this.officeDraftPath(key);
    if (!existsSync(sourcePath)) return;

    const uploadDir = join(process.cwd(), 'uploads', 'documents');
    if (!existsSync(uploadDir)) mkdirSync(uploadDir, { recursive: true });
    const storageFileName = `${key}-${randomBytes(4).toString('hex')}.docx`;
    const targetPath = join(uploadDir, storageFileName);
    await copyFile(sourcePath, targetPath);
    const fileStat = await stat(targetPath);
    const displayName = `${basename(params.title || 'van-ban', '.docx')}.docx`;

    // Mỗi lần lưu nháp chỉ giữ 1 DOCX nguồn — tránh xếp chồng khi mở lại tab PDF.
    await this.prisma.docAttachment.updateMany({
      where: {
        documentId: params.documentId,
        deletedAt: null,
        fileType: 'docx',
      },
      data: { deletedAt: new Date() },
    });

    await this.prisma.docAttachment.create({
      data: {
        branchId: params.branchId,
        documentId: params.documentId,
        fileName: displayName,
        filePath: `/uploads/documents/${storageFileName}`,
        fileSize: BigInt(fileStat.size),
        fileType: 'docx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        fileHash: randomBytes(16).toString('hex').slice(0, 64),
        uploadedByUsername: params.username,
      },
    });
  }

  private isDocumentNumberTakenError(err: unknown): boolean {
    return (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002' &&
      String(err.meta?.target ?? '').includes('document_number')
    );
  }

  private async assertDocumentNumberAvailable(
    branchId: number,
    documentNumber: string,
    excludeDocumentId?: number,
    options?: { releaseReusable?: boolean },
  ): Promise<void> {
    const existing = await this.prisma.document.findFirst({
      where: {
        branchId,
        documentNumber,
        ...(excludeDocumentId ? { id: { not: excludeDocumentId } } : {}),
      },
      select: { id: true, title: true, status: true, deletedAt: true },
    });
    if (existing) {
      const canReuseNumber =
        !!existing.deletedAt ||
        ['overdue', 'cancelled', 'withdrawn', 'rejected'].includes(
          existing.status,
        );
      if (canReuseNumber) {
        if (options?.releaseReusable) {
          await this.prisma.document.update({
            where: { id: existing.id },
            data: {
              documentNumber: this.releasedDocumentNumber(
                documentNumber,
                existing.id,
              ),
            },
          });
        }
        return;
      }
      throw new BadRequestException(
        `Số/ký hiệu văn bản "${documentNumber}" đã được sử dụng (văn bản #${existing.id}: ${existing.title}). Vui lòng chọn số khác hoặc để trống để hệ thống tự sinh.`,
      );
    }
  }

  private releasedDocumentNumber(documentNumber: string, documentId: number) {
    const suffix = `~OLD${documentId}`;
    return (
      `${documentNumber}`.slice(0, Math.max(1, 50 - suffix.length)) + suffix
    );
  }

  async validateCreateInfo(
    dto: {
      title?: string | null;
      documentTypeId?: number | null;
      documentNumber?: string | null;
    },
    branchId: number,
  ) {
    const title = String(dto.title ?? '').trim();
    if (!title) {
      throw new BadRequestException('Vui lòng nhập tiêu đề văn bản');
    }
    if (title.length > 500) {
      throw new BadRequestException(
        'Tiêu đề văn bản không được vượt quá 500 ký tự',
      );
    }

    const documentTypeId = Number(dto.documentTypeId);
    if (!Number.isInteger(documentTypeId) || documentTypeId <= 0) {
      throw new BadRequestException('Vui lòng chọn loại văn bản');
    }
    const docType = await this.prisma.documentType.findFirst({
      where: { id: documentTypeId, status: 'active' },
      select: { id: true },
    });
    if (!docType) {
      throw new BadRequestException(
        'Loại văn bản không tồn tại hoặc đã bị xóa',
      );
    }

    const documentNumber = String(dto.documentNumber ?? '').trim();
    if (documentNumber) {
      await this.assertDocumentNumberAvailable(branchId, documentNumber);
    }

    return { ok: true };
  }

  private resolveChromeExecutablePath(): string | undefined {
    const fromEnv = String(process.env.CHROME_EXECUTABLE_PATH ?? '').trim();
    if (fromEnv && existsSync(fromEnv)) {
      return fromEnv;
    }

    const candidates: string[] =
      process.platform === 'win32'
        ? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe']
        : [
            '/usr/bin/chromium-browser',
            '/usr/bin/chromium',
            '/usr/bin/google-chrome',
          ];

    return candidates.find((p) => existsSync(p));
  }

  /**
   * Khi luồng có bước ký số (sign) nhưng người dùng tạo VB bằng HTML
   * (không upload PDF), hệ thống sẽ render HTML -> PDF và tạo DocAttachment.
   *
   * Lưu ý: render bằng Puppeteer nên cần Chrome/Chromium có sẵn.
   */
  private async ensurePdfAttachmentFromHtml(params: {
    documentId: number;
    username: string;
    branchId: number;
    html: string;
    documentNumber?: string | null;
    title?: string | null;
  }) {
    const { documentId, username, branchId, html, documentNumber, title } =
      params;

    // Some frontend payloads may accidentally contain Quill UI (toolbar/container).
    // For HTML -> PDF render we only want the document content.
    const stripQuillUi = (input: string): string => {
      const raw = input || '';

      // 1) If HTML contains a Quill editor wrapper, always extract only its inner content.
      // This is the most robust way to remove toolbar/UI markup regardless of where it sits.
      const editorMatch = raw.match(
        /<div[^>]*class=(["']).*?ql-editor.*?\1[^>]*>([\s\S]*?)<\/div>/i,
      );
      let s = editorMatch ? editorMatch[2] : raw;

      // 2) Remove any remaining Quill UI fragments (best-effort).
      s = s
        .replace(
          /<div[^>]*class=(["']).*?ql-toolbar.*?\1[^>]*>[\s\S]*?<\/div>/gi,
          '',
        )
        .replace(
          /<div[^>]*class=(["']).*?ql-container.*?\1[^>]*>[\s\S]*?<\/div>/gi,
          '',
        )
        .replace(
          /<div[^>]*class=(["']).*?ql-snow.*?\1[^>]*>[\s\S]*?<\/div>/gi,
          '',
        )
        // Also remove direct toolbar nodes if they appear as spans/buttons.
        .replace(/class=(["']).*?ql-toolbar.*?\1/gi, '');

      return s;
    };

    const htmlBody = stripQuillUi(html || '');
    if (!htmlBody.trim()) {
      throw new BadRequestException(
        'Văn bản HTML đang trống nên không thể tạo PDF để ký số.',
      );
    }

    const UPLOAD_DIR = join(process.cwd(), 'uploads', 'documents');
    if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });

    const chromePath = this.resolveChromeExecutablePath();

    // Keep wrapper close to Quill rendering so generated PDF preserves formatting.
    const wrappedHtml = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8"/>
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;1,400&display=swap');

      @page { 
        size: A4; 
        margin: 20mm 20mm 20mm 30mm; 
      }

      html, body {
        margin: 0;
        padding: 0;
        background: transparent;
        font-family: "Times New Roman", "Be Vietnam Pro", Times, serif;
        font-size: 14px;
      }

      * { box-sizing: border-box; }

      body {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
        color: #111827;
        line-height: 1.5;
      }

      .pdf-content,
      .ql-editor {
        white-space: pre-wrap;
        word-wrap: break-word;
        tab-size: 4;
        -moz-tab-size: 4;
      }

      .pdf-content p,
      .pdf-content div,
      .pdf-content span,
      .pdf-content li,
      .pdf-content td,
      .pdf-content th,
      .ql-editor p,
      .ql-editor div,
      .ql-editor span,
      .ql-editor li,
      .ql-editor td,
      .ql-editor th {
        white-space: inherit;
        word-break: inherit;
      }

      .pdf-content table td,
      .pdf-content table th,
      .ql-editor table td,
      .ql-editor table th {
        white-space: normal !important;
      }

      .ql-editor p,
      .ql-editor h1,
      .ql-editor h2,
      .ql-editor h3,
      .ql-editor h4,
      .ql-editor h5,
      .ql-editor h6 {
        margin: 0 0 0.55em;
      }

      img { max-width: 100%; }

      .ql-align-center { text-align: center; }
      .ql-align-right { text-align: right; }
      .ql-align-justify { text-align: justify; }

      .ql-indent-1 { padding-left: 3em; }
      .ql-indent-2 { padding-left: 6em; }
      .ql-indent-3 { padding-left: 9em; }
      .ql-indent-4 { padding-left: 12em; }
      .ql-indent-5 { padding-left: 15em; }
      .ql-indent-6 { padding-left: 18em; }
      .ql-indent-7 { padding-left: 21em; }
      .ql-indent-8 { padding-left: 24em; }

      .ql-font-arial { font-family: Arial, sans-serif; }
      .ql-font-times-new-roman { font-family: "Times New Roman", serif; }
      .ql-font-calibri { font-family: Calibri, "Segoe UI", sans-serif; }
      .ql-font-roboto { font-family: Roboto, "Segoe UI", sans-serif; }
      .ql-font-tahoma { font-family: Tahoma, sans-serif; }
      .ql-font-verdana { font-family: Verdana, sans-serif; }
      .ql-font-georgia { font-family: Georgia, serif; }
      .ql-font-garamond { font-family: Garamond, serif; }
      .ql-font-palatino { font-family: "Palatino Linotype", Palatino, serif; }
      .ql-font-courier-new { font-family: "Courier New", monospace; }
      .ql-font-helvetica { font-family: Helvetica, Arial, sans-serif; }
      .ql-font-segoe-ui { font-family: "Segoe UI", sans-serif; }
      .ql-font-inter { font-family: Inter, "Segoe UI", sans-serif; }
      .ql-font-open-sans { font-family: "Open Sans", sans-serif; }
      .ql-font-noto-sans { font-family: "Noto Sans", sans-serif; }
      .ql-font-ibm-plex-sans { font-family: "IBM Plex Sans", sans-serif; }

      .ql-size-8px { font-size: 8px; }
      .ql-size-9px { font-size: 9px; }
      .ql-size-10px { font-size: 10px; }
      .ql-size-11px { font-size: 11px; }
      .ql-size-12px { font-size: 12px; }
      .ql-size-13px { font-size: 13px; }
      .ql-size-14px { font-size: 14px; }
      .ql-size-15px { font-size: 15px; }
      .ql-size-16px { font-size: 16px; }
      .ql-size-18px { font-size: 18px; }
      .ql-size-20px { font-size: 20px; }
      .ql-size-22px { font-size: 22px; }
      .ql-size-24px { font-size: 24px; }
      .ql-size-28px { font-size: 28px; }
      .ql-size-32px { font-size: 32px; }
      .ql-size-36px { font-size: 36px; }
      .ql-size-40px { font-size: 40px; }
      .ql-size-48px { font-size: 48px; }
      .ql-size-56px { font-size: 56px; }
      .ql-size-72px { font-size: 72px; }

      ul, ol { margin: 0 0 0.75em 1.25em; padding: 0; }
      li { margin: 0.15em 0; }

      table { 
        border-collapse: collapse; 
        width: 100%; 
        table-layout: auto; 
        margin: 12px 0;
        border: none !important;
      }

      /* Better table layout support */
      table.quill-better-table {
        table-layout: fixed !important;
      }
      
      table td, table th {
        border: none !important; /* Force hide borders in PDF as requested */
        vertical-align: top; 
        padding: 5px 8px;
        min-height: 20px;
        word-break: break-word;
        overflow-wrap: break-word;
        line-height: 1.4 !important;
        white-space: normal;
      }

      /* Header công văn VN — khớp editor (.ql-editor org-national) */
      table[data-vn-layout="org-national"],
      table.vn-org-national-table {
        table-layout: fixed !important;
        width: 100% !important;
        border-collapse: collapse !important;
        margin-top: 0 !important;
      }
      table[data-vn-layout="org-national"] col:first-child,
      table.vn-org-national-table col:first-child,
      table[data-vn-layout="org-national"] td:first-child,
      table.vn-org-national-table td:first-child,
      table[data-vn-layout="org-national"] th:first-child,
      table.vn-org-national-table th:first-child {
        width: 32% !important;
      }
      table[data-vn-layout="org-national"] col:last-child,
      table.vn-org-national-table col:last-child,
      table[data-vn-layout="org-national"] td:last-child,
      table.vn-org-national-table td:last-child,
      table[data-vn-layout="org-national"] th:last-child,
      table.vn-org-national-table th:last-child {
        width: 68% !important;
      }
      table[data-vn-layout="org-national"] tr:first-child td:first-child,
      table.vn-org-national-table tr:first-child td:first-child {
        text-align: center !important;
        font-weight: 700 !important;
        word-break: normal !important;
        overflow-wrap: normal !important;
      }
      table[data-vn-layout="org-national"] tr:first-child td:last-child,
      table.vn-org-national-table tr:first-child td:last-child {
        text-align: center !important;
        font-weight: 700 !important;
        word-break: normal !important;
        overflow-wrap: normal !important;
      }
      table[data-vn-layout="org-national"] tr:nth-child(2) td:first-child,
      table.vn-org-national-table tr:nth-child(2) td:first-child {
        text-align: left !important;
      }
      table[data-vn-layout="org-national"] tr:nth-child(2) td:last-child,
      table.vn-org-national-table tr:nth-child(2) td:last-child {
        text-align: right !important;
      }

      .quill-better-table-cell-line {
        margin: 0;
        padding: 0;
      }

      table.vn-signature-table,
      table[data-vn-layout="sig-table"] {
        margin-top: 20px;
        background: transparent !important;
      }
      table.vn-signature-table td,
      table[data-vn-layout="sig-table"] td {
        text-align: center !important;
        background: transparent !important;
      }

      /* Support template authors to explicitly paginate */
      .pdf-page { page-break-after: always; }

      br.pdf-page-break {
        page-break-after: always;
      }

      /* Support repeating header/footer across pages */
      .pdf-header, .pdf-footer {
        position: fixed;
        left: 0;
        right: 0;
        z-index: 10;
      }

      /* Prevent awkward page splits in table rows */
      table, tr {
        break-inside: avoid;
        page-break-inside: avoid;
      }
      td, th {
        break-inside: auto;
      }
    </style>
  </head>
  <body><div class="pdf-content ql-editor">${htmlBody}</div></body>
</html>`;

    let browser: any = null;
    try {
      const launchOptions: any = {
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
      };

      if (chromePath) {
        launchOptions.executablePath = chromePath;
      }

      browser = await puppeteer.launch(launchOptions);
      const page = await browser.newPage();
      await page.setContent(wrappedHtml, { waitUntil: 'networkidle0' });
      const pdfBytes = (await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        margin: { top: '20mm', right: '20mm', bottom: '20mm', left: '30mm' },
      })) as Uint8Array;

      const toSafePart = (value?: string | null) =>
        String(value ?? '')
          .replace(/[\\/:*?"<>|]+/g, '-')
          .replace(/\s+/g, ' ')
          .trim();

      const safeNumber = toSafePart(documentNumber);
      const safeTitle = toSafePart(title);
      const displayBaseName = [safeNumber, safeTitle]
        .filter(Boolean)
        .join(' - ');
      const displayFileName = `${displayBaseName || `VB-${documentId}`}.pdf`;

      const storageBase = displayBaseName || `doc-html-${documentId}`;
      const storageFileName = `${storageBase}-${Date.now()}-${randomBytes(6)
        .toString('hex')
        .slice(0, 12)}.pdf`;

      const absPath = join(UPLOAD_DIR, storageFileName);
      await writeFile(absPath, Buffer.from(pdfBytes));

      const fileSize = BigInt(Buffer.from(pdfBytes).length);
      const fileHash = randomBytes(16).toString('hex').slice(0, 64);

      const attachment = await this.prisma.docAttachment.create({
        data: {
          branchId,
          documentId,
          fileName: displayFileName,
          filePath: `/uploads/documents/${storageFileName}`,
          fileSize,
          fileType: 'pdf',
          mimeType: 'application/pdf',
          fileHash,
          uploadedByUsername: username,
        },
      });

      // Best-effort: cập nhật contentText từ PDF để AI summarization dùng được ngay.
      try {
        await this.syncContentTextFromPdfAttachments(documentId);
      } catch {
        // Không chặn luồng ký số nếu trích xuất text thất bại.
      }

      return attachment;
    } finally {
      if (browser) {
        try {
          await browser.close();
        } catch {
          // ignore
        }
      }
    }
  }

  /**
   * Dùng cho UI soạn thảo theo template:
   * - Tạo/đảm bảo có 1 PDF attachment render từ HTML (nếu chưa có)
   * - Trả về attachment PDF để UI mở màn vẽ vùng ký.
   */
  async ensureHtmlPdfAttachment(params: {
    documentId: number;
    username: string;
    branchId: number;
    htmlOverride?: string;
  }) {
    const { documentId, username, branchId, htmlOverride } = params;

    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        DocAttachments: { where: { deletedAt: null, fileType: 'pdf' } },
      },
    });
    if (!doc) throw new NotFoundException(`Document #${documentId} not found`);

    if (
      !htmlOverride &&
      doc.DocAttachments?.length &&
      doc.DocAttachments.length > 0
    ) {
      // Prefer the most recently created attachment.
      const latest = [...doc.DocAttachments].sort((a, b) =>
        (b as any).uploadedAt && (a as any).uploadedAt
          ? Number(new Date((b as any).uploadedAt)) -
            Number(new Date((a as any).uploadedAt))
          : b.id - a.id,
      )[0];
      return latest;
    }

    const htmlForPdf = (htmlOverride ?? doc.content ?? '').toString();
    const normalizeHtmlForCompare = (input: string) =>
      input.replace(/\s+/g, ' ').trim();

    if (doc.DocAttachments?.length && doc.DocAttachments.length > 0) {
      const latest = [...doc.DocAttachments].sort((a, b) =>
        (b as any).uploadedAt && (a as any).uploadedAt
          ? Number(new Date((b as any).uploadedAt)) -
            Number(new Date((a as any).uploadedAt))
          : b.id - a.id,
      )[0];
      if (
        normalizeHtmlForCompare(htmlForPdf) ===
        normalizeHtmlForCompare(doc.content ?? '')
      ) {
        return latest;
      }
      await this.prisma.docAttachment.updateMany({
        where: { documentId, deletedAt: null, fileType: 'pdf' },
        data: { deletedAt: new Date() },
      });
    }

    await this.ensurePdfAttachmentFromHtml({
      documentId,
      username,
      branchId,
      html: htmlForPdf,
      documentNumber: (doc as any).documentNumber ?? null,
      title: (doc as any).title ?? null,
    });

    const created = await this.prisma.docAttachment.findFirst({
      where: { documentId, deletedAt: null, fileType: 'pdf' },
      orderBy: { id: 'desc' },
    });
    if (!created) {
      throw new BadRequestException(
        'Không thể tạo PDF từ HTML để vẽ vùng ký. Vui lòng kiểm tra nội dung soạn thảo và thử lại.',
      );
    }
    return created;
  }

  async ensureOfficeDraftPdfAttachment(params: {
    documentId: number;
    username: string;
    branchId: number;
    officeDraftKey: string;
    documentKey?: string;
  }) {
    const { documentId, username, branchId } = params;
    const key = this.assertOfficeDraftKey(
      String(params.officeDraftKey ?? '').trim(),
    );
    const docxPath = this.officeDraftPath(key);
    if (!existsSync(docxPath)) {
      throw new NotFoundException(
        'Không tìm thấy file DOCX nháp ONLYOFFICE để chuyển PDF',
      );
    }

    await this.forceSaveOfficeDraft({
      officeDraftKey: key,
      documentKey: params.documentKey,
      waitMs: 10000,
    });

    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
    });
    if (!doc) throw new NotFoundException(`Document #${documentId} not found`);

    let pdfBuffer: Buffer;
    const docxUrl = `${this.publicBaseUrl()}/uploads/office-drafts/${key}.docx`;
    try {
      pdfBuffer = await this.convertDocxToPdfWithOnlyOffice({
        key,
        title: `${key}.docx`,
        docxUrl,
      });
    } catch (onlyOfficeErr: any) {
      try {
        const docxBuffer = await readFile(docxPath);
        pdfBuffer = await this.convertDocxToPdfWithLibreOffice({
          key,
          docxBuffer,
        });
      } catch (libreOfficeErr: any) {
        throw new BadRequestException(
          `Không thể chuyển DOCX sang PDF bằng ONLYOFFICE (${onlyOfficeErr?.message ?? 'Document Server chưa sẵn sàng'}) hoặc LibreOffice (${libreOfficeErr?.message ?? 'LibreOffice chưa sẵn sàng'})`,
        );
      }
    }

    if (!pdfBuffer?.length) {
      throw new BadRequestException('LibreOffice không trả về nội dung PDF');
    }

    const uploadDir = join(process.cwd(), 'uploads', 'documents');
    if (!existsSync(uploadDir)) mkdirSync(uploadDir, { recursive: true });

    await this.prisma.docAttachment.updateMany({
      where: { documentId, deletedAt: null, fileType: 'pdf' },
      data: { deletedAt: new Date() },
    });

    const toSafePart = (value?: string | null) =>
      String(value ?? '')
        .replace(/[\\/:*?"<>|]+/g, '-')
        .replace(/\s+/g, ' ')
        .trim();
    const displayBaseName = [
      toSafePart((doc as any).documentNumber),
      toSafePart((doc as any).title),
    ]
      .filter(Boolean)
      .join(' - ');
    const displayFileName = `${displayBaseName || `VB-${documentId}`}.pdf`;
    const storageFileName = `office-draft-${documentId}-${Date.now()}-${randomBytes(
      6,
    )
      .toString('hex')
      .slice(0, 12)}.pdf`;
    const absPath = join(uploadDir, storageFileName);
    await writeFile(absPath, pdfBuffer);

    const attachment = await this.prisma.docAttachment.create({
      data: {
        branchId,
        documentId,
        fileName: displayFileName,
        filePath: `/uploads/documents/${storageFileName}`,
        fileSize: BigInt(pdfBuffer.length),
        fileType: 'pdf',
        mimeType: 'application/pdf',
        fileHash: randomBytes(16).toString('hex').slice(0, 64),
        uploadedByUsername: username,
      },
    });

    try {
      await this.syncContentTextFromPdfAttachments(documentId);
    } catch {
      // Không chặn luồng chèn vùng ký nếu trích xuất text thất bại.
    }

    return attachment;
  }

  /**
   * Trình lại sau khi sửa: DOCX là nguồn nội dung. Thay mọi PDF trình ký
   * đang còn bằng đúng một bản render mới, để file cũ không bị nhân bản.
   */
  private async refreshSigningPdfFromLatestDocx(params: {
    documentId: number;
    username: string;
    branchId: number;
    documentNumber?: string | null;
    title?: string | null;
  }): Promise<boolean> {
    const { documentId, username, branchId } = params;
    const latestDocx = await this.prisma.docAttachment.findFirst({
      where: { documentId, deletedAt: null, fileType: 'docx' },
      orderBy: { id: 'desc' },
    });
    if (!latestDocx?.filePath) return false;

    const liveAttachments = await this.prisma.docAttachment.findMany({
      where: { documentId, deletedAt: null },
      orderBy: { id: 'desc' },
      select: {
        id: true,
        fileName: true,
        fileType: true,
        signatureZones: true,
        uploadedAt: true,
      },
    });
    const previousPdfs = liveAttachments.filter(
      (attachment) =>
        String(attachment.fileType ?? '').toLowerCase() === 'pdf' ||
        String(attachment.fileName ?? '')
          .toLowerCase()
          .endsWith('.pdf'),
    );
    const newestPdfAt = previousPdfs.reduce(
      (max, attachment) =>
        Math.max(max, new Date(attachment.uploadedAt).getTime()),
      0,
    );
    // PDF mới hơn DOCX là file người dùng vừa tải lên — không ghi đè.
    if (
      previousPdfs.length > 0 &&
      new Date(latestDocx.uploadedAt).getTime() <= newestPdfAt
    ) {
      return false;
    }

    const relativePath = latestDocx.filePath.replace(/^\/+/, '');
    const docxAbsPath = join(process.cwd(), relativePath);
    if (!existsSync(docxAbsPath)) return false;

    const docxBuffer = await readFile(docxAbsPath);
    const convertKey = `doc-${documentId}`;
    const docxUrl = `${this.publicBaseUrl()}${
      latestDocx.filePath.startsWith('/') ? '' : '/'
    }${latestDocx.filePath}`;

    let pdfBuffer: Buffer;
    try {
      pdfBuffer = await this.convertDocxToPdfWithOnlyOffice({
        key: convertKey,
        title: latestDocx.fileName || `${convertKey}.docx`,
        docxUrl,
      });
    } catch (onlyOfficeErr: any) {
      try {
        pdfBuffer = await this.convertDocxToPdfWithLibreOffice({
          key: convertKey,
          docxBuffer,
        });
      } catch (libreOfficeErr: any) {
        throw new BadRequestException(
          `Không thể tạo lại PDF trình ký từ file Word (${onlyOfficeErr?.message ?? 'ONLYOFFICE lỗi'}; ${libreOfficeErr?.message ?? 'LibreOffice lỗi'})`,
        );
      }
    }

    if (!pdfBuffer?.length) {
      throw new BadRequestException(
        'Không thể tạo lại PDF trình ký từ file Word đã chỉnh sửa',
      );
    }

    const carriedZones = previousPdfs.find(
      (attachment) => attachment.signatureZones != null,
    )?.signatureZones;

    const uploadDir = join(process.cwd(), 'uploads', 'documents');
    if (!existsSync(uploadDir)) mkdirSync(uploadDir, { recursive: true });

    if (previousPdfs.length > 0) {
      await this.prisma.docAttachment.updateMany({
        where: { id: { in: previousPdfs.map((attachment) => attachment.id) } },
        data: { deletedAt: new Date() },
      });
    }

    const toSafePart = (value?: string | null) =>
      String(value ?? '')
        .replace(/[\\/:*?"<>|]+/g, '-')
        .replace(/\s+/g, ' ')
        .trim();
    const displayBaseName = [
      toSafePart(params.documentNumber),
      toSafePart(params.title),
    ]
      .filter(Boolean)
      .join(' - ');
    const displayFileName = `${displayBaseName || `VB-${documentId}`}.pdf`;
    const storageFileName = `office-draft-${documentId}-${Date.now()}-${randomBytes(
      6,
    )
      .toString('hex')
      .slice(0, 12)}.pdf`;
    await writeFile(join(uploadDir, storageFileName), pdfBuffer);

    await this.prisma.docAttachment.create({
      data: {
        branchId,
        documentId,
        fileName: displayFileName,
        filePath: `/uploads/documents/${storageFileName}`,
        fileSize: BigInt(pdfBuffer.length),
        fileType: 'pdf',
        mimeType: 'application/pdf',
        fileHash: randomBytes(16).toString('hex').slice(0, 64),
        uploadedByUsername: username,
        ...(carriedZones != null
          ? { signatureZones: jsonInput(carriedZones) }
          : {}),
      },
    });

    try {
      await this.syncContentTextFromPdfAttachments(documentId);
    } catch {
      // Không chặn trình ký nếu trích xuất text thất bại.
    }

    return true;
  }

  async updateAttachmentSignatureZones(params: {
    documentId: number;
    attachmentId: number;
    username: string;
    zones: any[];
  }) {
    const { documentId, attachmentId, zones } = params;

    const att = await this.prisma.docAttachment.findFirst({
      where: { id: attachmentId, documentId, deletedAt: null },
      select: { id: true },
    });
    if (!att) {
      throw new NotFoundException(
        `Attachment #${attachmentId} not found for document #${documentId}`,
      );
    }

    return this.prisma.docAttachment.update({
      where: { id: attachmentId },
      data: { signatureZones: jsonInput(this.normalizeSignatureZones(zones)) },
    });
  }

  private normalizeSignatureZones(zones?: any[] | null) {
    if (!Array.isArray(zones)) return [];
    const normalized = zones.map((zone) => {
      const assigneeName = String(zone?.assigneeName ?? '');
      const signatureType =
        zone?.signatureType === 'INITIAL' || assigneeName.includes('Ký nháy')
          ? 'INITIAL'
          : zone?.signatureType === 'APPROVAL' ||
              assigneeName.includes('Ký duyệt')
            ? 'APPROVAL'
            : 'INTERNAL';
      const explicitSequence = Number(zone?.signerSequence);
      const nameSequence = assigneeName.match(/\d+/)?.[0];
      const signerSequence =
        Number.isFinite(explicitSequence) && explicitSequence > 0
          ? explicitSequence
          : nameSequence
            ? Number(nameSequence)
            : undefined;
      return { ...zone, signatureType, signerSequence };
    });

    (['INITIAL', 'APPROVAL'] as const).forEach((type) => {
      normalized
        .filter((zone) => zone.signatureType === type)
        .sort(
          (a, b) =>
            Number(a?.page ?? 1) - Number(b?.page ?? 1) ||
            Number(a?.yPercent ?? 0) - Number(b?.yPercent ?? 0) ||
            Number(a?.xPercent ?? 0) - Number(b?.xPercent ?? 0),
        )
        .forEach((zone, index) => {
          if (zone.signerSequence == null) zone.signerSequence = index + 1;
        });
    });

    return normalized;
  }

  private toAbsPath(filePath: string): string {
    // filePath trong DB đang lưu dạng "/uploads/documents/xxx.pdf"
    const normalized = (filePath ?? '').replace(/^\/+/, '');
    return join(process.cwd(), normalized);
  }

  private async extractPdfText(absPath: string): Promise<string> {
    const buf = await readFile(absPath);
    const parsed = await (pdfParse as any)(buf);
    return (parsed.text ?? '').trim();
  }

  /**
   * Trích text từ tất cả file PDF đính kèm của văn bản và ghi vào `documents.contentText`.
   * Nếu trích xuất rỗng thì không ghi đè.
   */
  private async syncContentTextFromPdfAttachments(documentId: number) {
    const attachments = await this.prisma.docAttachment.findMany({
      where: { documentId, fileType: 'pdf', deletedAt: null },
      select: { filePath: true },
    });

    if (!attachments.length) return;

    const parts: string[] = [];
    for (const att of attachments) {
      const absPath = this.toAbsPath(att.filePath);
      if (!existsSync(absPath)) continue;
      try {
        const text = await this.extractPdfText(absPath);
        if (text) parts.push(text);
      } catch {
        // ignore file lỗi để không làm chết request
      }
    }

    const combined = parts.join('\n\n').replace(/\s+\n/g, '\n').trim();
    if (!combined) return;

    // Giới hạn để tránh payload quá lớn cho DB/Ai.
    const limited =
      combined.length > 30000 ? combined.slice(0, 30000) : combined;
    await this.prisma.document.update({
      where: { id: documentId },
      data: { contentText: limited },
    });
  }

  private isPublicUploadedAudience(doc: {
    specificAssignees?: unknown;
    receiverDepartmentId?: number | null;
    receiverBravoDepartmentId?: number | null;
    receiverDepartmentIds?: unknown;
    receiverBravoDepartmentIds?: unknown;
  }): boolean {
    const storedAudience = (doc.specificAssignees as any)?.__uploadAudience;
    if (storedAudience === 'public') return true;
    if (storedAudience === 'department' || storedAudience === 'private') {
      return false;
    }
    const localDeptIds = [
      ...(doc.receiverDepartmentId ? [doc.receiverDepartmentId] : []),
      ...parseNumberArray(doc.receiverDepartmentIds),
    ];
    const bravoDeptIds = [
      ...(doc.receiverBravoDepartmentId ? [doc.receiverBravoDepartmentId] : []),
      ...parseNumberArray(doc.receiverBravoDepartmentIds),
    ];
    return localDeptIds.length === 0 && bravoDeptIds.length === 0;
  }

  private extractStringTokens(raw: unknown): string[] {
    return Array.isArray(raw)
      ? Array.from(
          new Set(
            raw
              .map((value) => String(value ?? '').trim())
              .filter((value) => value.length > 0),
          ),
        )
      : [];
  }

  private extractViewerMeta(specificAssignees: unknown): {
    bravoDepartmentIds: number[];
    userTokens: string[];
    usernames: string[];
  } {
    const raw = specificAssignees as any;
    return {
      bravoDepartmentIds: this.normalizeReceiverIds(
        raw?.__viewerBravoDepartmentIds,
      ),
      userTokens: this.extractStringTokens(raw?.__viewerUserIds),
      usernames: this.extractStringTokens(raw?.__viewerUsernames),
    };
  }

  private isRestrictedConfidentiality(value?: string | null): boolean {
    const conf = String(value ?? '').toLowerCase();
    return conf === 'mat' || conf === 'toi_mat';
  }

  private assertRestrictedConfidentialityScope(input: {
    confidentiality?: string | null;
    uploadAudience?: string | null;
    receiverBravoDepartmentIds?: number[] | null;
    receiverBravoDepartmentId?: number | null;
    receiverDepartmentIds?: number[] | null;
    receiverDepartmentId?: number | null;
    uploadRecipientUserIds?: unknown;
    viewerBravoDepartmentIds?: number[] | null;
    viewerUserIds?: unknown;
  }) {
    if (!this.isRestrictedConfidentiality(input.confidentiality)) return;

    if (String(input.uploadAudience ?? '').toLowerCase() === 'public') {
      throw new BadRequestException(
        'Văn bản Mật/Tối mật không được gửi tới Tất cả. Vui lòng Chỉ định nơi nhận.',
      );
    }

    const receiverBravoIds = this.normalizeReceiverIds([
      ...(input.receiverBravoDepartmentIds ?? []),
      ...(input.receiverBravoDepartmentId
        ? [input.receiverBravoDepartmentId]
        : []),
    ]);
    const receiverDeptIds = this.normalizeReceiverIds([
      ...(input.receiverDepartmentIds ?? []),
      ...(input.receiverDepartmentId ? [input.receiverDepartmentId] : []),
    ]);
    const recipientTokens = this.extractStringTokens(
      input.uploadRecipientUserIds,
    );
    const isTopSecret =
      String(input.confidentiality ?? '').toLowerCase() === 'toi_mat';

    if (isTopSecret) {
      if (receiverBravoIds.length > 0 || receiverDeptIds.length > 0) {
        throw new BadRequestException(
          'Văn bản Tối mật chỉ được Chỉ định người nhận cụ thể (không chọn phòng ban).',
        );
      }
      if (recipientTokens.length === 0) {
        throw new BadRequestException(
          'Văn bản Tối mật phải Chỉ định ít nhất 1 người nhận cụ thể.',
        );
      }
      const viewerBravoIds = this.normalizeReceiverIds(
        input.viewerBravoDepartmentIds ?? [],
      );
      if (viewerBravoIds.length > 0) {
        throw new BadRequestException(
          'Văn bản Tối mật chỉ được Chỉ định Viewer là người cụ thể (không chọn phòng ban).',
        );
      }
      return;
    }

    if (
      receiverBravoIds.length === 0 &&
      receiverDeptIds.length === 0 &&
      recipientTokens.length === 0
    ) {
      throw new BadRequestException(
        'Văn bản Mật/Tối mật phải Chỉ định ít nhất 1 phòng ban hoặc 1 người nhận.',
      );
    }
  }

  private normalizeDocumentDate(
    value?: string | Date | null,
  ): Date | null | undefined {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    const parsed = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException('Ngày hiệu lực/hết hạn không hợp lệ');
    }
    return parsed;
  }

  private validateDocumentEffectiveWindow(input: {
    effectiveDate?: string | Date | null;
    expiryDate?: string | Date | null;
    expiryReminderDays?: number | null;
  }) {
    const effectiveDate = this.normalizeDocumentDate(input.effectiveDate);
    const expiryDate = this.normalizeDocumentDate(input.expiryDate);
    const expiryReminderDays =
      input.expiryReminderDays == null
        ? null
        : Number(input.expiryReminderDays);

    if (
      expiryReminderDays != null &&
      (!Number.isFinite(expiryReminderDays) || expiryReminderDays < 0)
    ) {
      throw new BadRequestException(
        'Số ngày nhắc trước phải lớn hơn hoặc bằng 0',
      );
    }
    if (
      effectiveDate &&
      expiryDate &&
      expiryDate.getTime() < effectiveDate.getTime()
    ) {
      throw new BadRequestException(
        'Ngày hết hạn phải lớn hơn hoặc bằng ngày hiệu lực',
      );
    }
    if (expiryReminderDays != null && !expiryDate) {
      throw new BadRequestException(
        'Cần chọn ngày hết hạn khi thiết lập nhắc nhở hiệu lực',
      );
    }

    return {
      effectiveDate,
      expiryDate,
      expiryReminderDays,
    };
  }

  private async buildViewerSpecificAssigneesMeta(
    dto: Pick<CreateDocumentDto, 'viewerBravoDepartmentIds' | 'viewerUserIds'>,
  ) {
    const viewerBravoDepartmentIds = this.normalizeReceiverIds(
      dto.viewerBravoDepartmentIds,
    );
    const viewerUserTokens = this.extractStringTokens(dto.viewerUserIds);
    const explicitViewerUsernames =
      await this.resolveUploadRecipientUsernames(viewerUserTokens);
    const deptViewerUsernames =
      viewerBravoDepartmentIds.length > 0
        ? await this.bravoEmployees.findUsernamesByDeptIds(
            viewerBravoDepartmentIds,
          )
        : [];
    const viewerUsernames = Array.from(
      new Set(
        [...explicitViewerUsernames, ...deptViewerUsernames]
          .map((value) => String(value ?? '').trim())
          .filter(Boolean),
      ),
    );

    return {
      viewerBravoDepartmentIds,
      viewerUserTokens,
      viewerUsernames,
    };
  }

  private async findBranchPublicUploadedDocumentIds(
    branchId?: number | null,
  ): Promise<number[]> {
    if (branchId == null || branchId <= 0) return [];
    const docs = await this.prisma.document.findMany({
      where: {
        branchId,
        deletedAt: null,
        status: 'uploaded',
        workflowId: null,
      },
      select: {
        id: true,
        specificAssignees: true,
        receiverDepartmentId: true,
        receiverBravoDepartmentId: true,
        receiverDepartmentIds: true,
        receiverBravoDepartmentIds: true,
      },
    });
    return docs
      .filter((doc) => this.isPublicUploadedAudience(doc))
      .map((doc) => doc.id);
  }

  private async findViewerAccessibleDocumentIds(
    branchId: number | null | undefined,
    username: string,
  ): Promise<number[]> {
    if (!branchId || !username) return [];
    const docs = await this.prisma.document.findMany({
      where: { branchId, deletedAt: null },
      select: { id: true, specificAssignees: true },
    });
    const normalized = username.trim().toLowerCase();
    return docs
      .filter((doc) =>
        this.extractViewerMeta(doc.specificAssignees).usernames.some(
          (item) => item.toLowerCase() === normalized,
        ),
      )
      .map((doc) => doc.id);
  }

  async findAll(
    query: QueryDocumentDto,
    username?: string,
    roleCode?: string,
    branchId?: number | null,
  ) {
    const {
      page = 1,
      limit = 10,
      status,
      keyword,
      filterType: requestedFilterType,
    } = query;
    // Không có filterType không có nghĩa là được xem toàn bộ. Chỉ admin
    // được mở rộng phạm vi trong nhánh my_documents bên dưới.
    const filterType = [
      'my_documents',
      'incoming',
      'outgoing',
      'managed_all',
    ].includes(String(requestedFilterType ?? ''))
      ? requestedFilterType
      : 'my_documents';
    const skip = (page - 1) * limit;

    // Văn bản thu hồi bằng API cũ vẫn giữ signing/initial_signing — chuẩn hóa sang withdrawn.
    await this.repairLegacyRecalledDocuments();

    const where: any = { deletedAt: null };
    if (branchId) where.branchId = branchId;
    if (status) where.status = status;
    if (keyword) {
      where.OR = [
        { title: containsIns(keyword) },
        { documentNumber: containsIns(keyword) },
      ];
    }

    // Phân quyền theo filterType
    if (username) {
      // Tải thông tin vai trò, phòng ban và vị trí của user hiện tại
      const me = await this.prisma.userRole.findFirst({
        where: { username: equalsIns(username) },
        select: {
          Role: { select: { code: true } },
        },
      });

      // Chỉ username trong allowlist (prod: giangdg) xem toàn bộ văn bản.
      // Admin khác (tuandh): đi nhánh giống user thường — không bypass company-wide.
      const isCompanyWide = isCompanyWideDocumentAdminUsername(username);

      const isIntermediateManager = me?.Role?.code === 'ROLE_MANAGER';

      const myDeptId = username
        ? await resolveUserDepartmentId(this.prisma, username)
        : null;
      const supplier = await this.supplierUsers.findByUsername(username);
      const myBravoDeptIds = await resolveUserBravoDepartmentIds(
        this.bravoEmployees,
        username,
        {
          supplierDeptId: supplier?.deptId,
          email: supplier?.email,
        },
      );
      const viewerDocIds = await this.findViewerAccessibleDocumentIds(
        branchId,
        username,
      );

      if (filterType === 'my_documents') {
        if (isCompanyWide) {
          // Admin/TGD được tra cứu toàn bộ văn bản trong chi nhánh.
        } else {
          const receivedUploadNotifications =
            await this.prisma.notification.findMany({
              where: {
                username,
                referenceType: 'document',
                referenceId: { not: null },
              },
              select: { referenceId: true },
            });
          const notifiedDocIds = Array.from(
            new Set(
              receivedUploadNotifications
                .map((item) => Number(item.referenceId))
                .filter((id) => Number.isFinite(id) && id > 0),
            ),
          );
          const receivedUploadedDocs = notifiedDocIds.length
            ? await this.prisma.document.findMany({
                where: {
                  id: { in: notifiedDocIds },
                  branchId: branchId ?? undefined,
                  deletedAt: null,
                  status: 'uploaded',
                },
                select: { id: true },
              })
            : [];
          const publicUploadedDocIds =
            await this.findBranchPublicUploadedDocumentIds(branchId);
          const accessOr: any[] = [{ createdByUsername: equalsIns(username) }];
          if (receivedUploadedDocs.length > 0) {
            accessOr.push({
              id: { in: receivedUploadedDocs.map((doc) => doc.id) },
            });
          }
          if (viewerDocIds.length > 0) {
            accessOr.push({ id: { in: viewerDocIds } });
          }
          if (publicUploadedDocIds.length > 0) {
            accessOr.push({ id: { in: publicUploadedDocIds } });
          }
          const existingOr = where.OR;
          delete where.OR;
          where.AND = [
            ...(where.AND ?? []),
            ...(existingOr ? [{ OR: existingOr }] : []),
            { OR: accessOr },
          ];
        }
      } else if (filterType === 'managed_all') {
        if (me?.Role?.code === 'ROLE_CUSTOMER') {
          where.createdByUsername = username;
        } else if (isCompanyWide) {
          // Lãnh đạo cấp cao nhất (TGD/Admin): xem toàn bộ văn bản trong chi nhánh (giữ nguyên where nền theo branch/status/keyword).
        } else if (isIntermediateManager) {
          const managedDepartments = await this.prisma.department.findMany({
            where: {
              branchId: branchId ?? undefined,
              status: 'active',
              managerUsername: username,
            },
            select: { id: true },
          });

          const seedDeptIds = new Set<number>();
          if (myDeptId) seedDeptIds.add(myDeptId);
          managedDepartments.forEach((d) => seedDeptIds.add(d.id));

          const scopedDeptIdsSet = new Set<number>();
          for (const deptId of Array.from(seedDeptIds)) {
            const descendants = await this.departments.getDescendantIds(deptId);
            descendants.forEach((id) => scopedDeptIdsSet.add(id));
          }

          const scopedDeptIds = Array.from(scopedDeptIdsSet);
          if (scopedDeptIds.length === 0) {
            where.id = { in: [] };
          } else {
            const [groupMembers, managedDepts] = await Promise.all([
              this.prisma.departmentGroupMember.findMany({
                where: {
                  Group: {
                    branchId: branchId ?? undefined,
                    status: 'active',
                    departmentId: { in: scopedDeptIds },
                  },
                },
                select: { username: true },
              }),
              this.prisma.department.findMany({
                where: {
                  id: { in: scopedDeptIds },
                  managerUsername: { not: null },
                },
                select: { managerUsername: true },
              }),
            ]);

            const managedUsernames = Array.from(
              new Set([
                username,
                ...groupMembers.map((u) => u.username),
                ...managedDepts
                  .map((d) => d.managerUsername)
                  .filter((u): u is string => Boolean(u)),
              ]),
            );

            const [createdDocs, receivedDocs, approvalDocs] = await Promise.all(
              [
                this.prisma.document.findMany({
                  where: {
                    branchId: branchId ?? undefined,
                    deletedAt: null,
                    createdByUsername: { in: managedUsernames },
                  },
                  select: { id: true },
                }),
                this.prisma.document.findMany({
                  where: {
                    branchId: branchId ?? undefined,
                    deletedAt: null,
                    receiverDepartmentId: { in: scopedDeptIds },
                  },
                  select: { id: true },
                }),
                this.prisma.docApproval.findMany({
                  where: {
                    approverUsername: { in: managedUsernames },
                    Document: {
                      branchId: branchId ?? undefined,
                      deletedAt: null,
                    },
                  },
                  select: { documentId: true },
                }),
              ],
            );

            const scopedDocIds = Array.from(
              new Set([
                ...createdDocs.map((d) => d.id),
                ...receivedDocs.map((d) => d.id),
                ...approvalDocs.map((a) => a.documentId),
              ]),
            );

            where.id = { in: scopedDocIds };
          }
        } else {
          // Các role còn lại không có phạm vi quản lý mở rộng (Nhân viên, Văn thư...)
          where.AND = [
            ...(where.AND ?? []),
            {
              OR: [
                { createdByUsername: username },
                ...(viewerDocIds.length > 0
                  ? [{ id: { in: viewerDocIds } }]
                  : []),
              ],
            },
          ];
        }
      } else if (filterType === 'incoming') {
        if (me?.Role?.code === 'ROLE_CUSTOMER') {
          where.createdByUsername = username;
        } else {
          // VB đến = VB đang chờ xử lý + VB đã ban hành (có lọc theo phòng ban nếu không phải TGD/Admin)
          const pendingApprovals = await this.prisma.docApproval.findMany({
            where: { approverUsername: username, status: 'waiting' },
            select: { documentId: true },
          });

          let publishedToUser: { documentId: number }[] = [];

          if (isCompanyWide) {
            // Lãnh đạo cấp cao nhất (TGD/Admin) xem toàn bộ VB đã ban hành trong chi nhánh
            publishedToUser = await this.prisma.docPublish.findMany({
              where: { branchId: branchId ?? undefined },
              select: { documentId: true },
            });
          } else {
            // Các role còn lại (bao gồm Manager/Employee/Secretary)
            // xem VB ban hành theo phạm vi phân phối (distributionScope).
            const targetDeptIds = new Set<number>();
            if (myDeptId) {
              const ancestors = await this.departments.getAncestorIds(myDeptId);
              ancestors.forEach((id) => targetDeptIds.add(id));

              if (isIntermediateManager) {
                const descendants =
                  await this.departments.getDescendantIds(myDeptId);
                descendants.forEach((id) => targetDeptIds.add(id));
              }
            }

            const targetDeptIdsArr = Array.from(targetDeptIds);
            const localReceiverMatches = targetDeptIdsArr.flatMap((id) => [
              { receiverDepartmentId: id },
              { receiverDepartmentIds: jsonArrayContains(id) },
            ]);
            const myBravoMatchIds = new Set<number>(myBravoDeptIds);
            if (myBravoDeptIds.length > 0) {
              const ancestorBravoIds =
                await this.departments.expandBravoDepartmentIdsWithAncestors(
                  myBravoDeptIds,
                );
              ancestorBravoIds.forEach((id) => myBravoMatchIds.add(id));
            }
            const bravoReceiverMatches = Array.from(myBravoMatchIds).flatMap(
              (id) => [
                { receiverBravoDepartmentId: id },
                { receiverBravoDepartmentIds: jsonArrayContains(id) },
              ],
            );
            const receiverMatches = [
              ...localReceiverMatches,
              ...bravoReceiverMatches,
            ];

            if (targetDeptIdsArr.length > 0 || myBravoMatchIds.size > 0) {
              publishedToUser = await this.prisma.docPublish.findMany({
                where: {
                  branchId: branchId ?? undefined,
                  OR: [
                    { distributionScope: 'branch' },
                    ...(targetDeptIdsArr.length > 0
                      ? [
                          {
                            distributionScope: {
                              in: ['block', 'department', 'mixed'],
                            },
                            OR: targetDeptIdsArr.map((id) => ({
                              distributionList: jsonArrayContains(id),
                            })),
                          },
                        ]
                      : []),
                    ...(receiverMatches.length > 0
                      ? [
                          {
                            Document: {
                              OR: receiverMatches,
                            },
                          },
                        ]
                      : []),
                    {
                      // Logic fallback cho các văn bản cũ (chưa có metadata phân phối)
                      // Creator.departmentId removed — skip creator-dept match
                      distributionScope: 'all',
                      Document: {
                        OR:
                          receiverMatches.length > 0
                            ? receiverMatches
                            : [{ id: { in: [] } }],
                      },
                    },
                  ],
                },
                select: { documentId: true },
              });
            }
          }

          const privatePublishedToUser =
            await this.findPrivatePublishedDocumentIdsForUser(
              username,
              branchId,
            );

          // Người đã tham gia ký/duyệt cũng cần thấy bản văn trong VB đến.
          const participantApprovals = await this.prisma.docApproval.findMany({
            where: {
              approverUsername: username,
              status: { in: ['done', 'delegated'] },
            },
            select: { documentId: true },
          });
          const participantSignatures = await this.prisma.docSignature.findMany(
            {
              where: { signerUsername: username },
              select: { documentId: true },
            },
          );

          let overdueProcessed: { documentId: number }[] = [];
          if (roleCode === 'ROLE_MANAGER' || roleCode === 'ROLE_DIRECTOR') {
            overdueProcessed = await this.prisma.docApproval.findMany({
              where: {
                approverUsername: username,
                status: { in: ['done', 'delegated'] },
                Document: { status: 'overdue', deletedAt: null },
              },
              select: { documentId: true },
            });
          }

          const publicUploadedDocIds =
            await this.findBranchPublicUploadedDocumentIds(branchId);

          // Người tạo/tự ban hành xem ở VB đi; người đã ký/duyệt vẫn giữ ở VB đến.
          // because those should only appear in their "Outgoing" tab once published.
          const docIdList = [
            ...pendingApprovals.map((a) => a.documentId),
            ...participantApprovals.map((a) => a.documentId),
            ...participantSignatures.map((s) => s.documentId),
            ...publishedToUser.map((p) => p.documentId),
            ...privatePublishedToUser,
            ...overdueProcessed.map((o) => o.documentId),
            ...publicUploadedDocIds,
            ...viewerDocIds,
          ];

          const myCreatedDocs = await this.prisma.document.findMany({
            where: { createdByUsername: username },
            select: { id: true },
          });
          const publishedByMe = await this.prisma.docPublish.findMany({
            where: { publishedByUsername: username },
            select: { documentId: true },
          });

          const excludeDocIds = new Set([
            ...myCreatedDocs.map((d) => d.id),
            ...publishedByMe.map((p) => p.documentId),
          ]);

          const finalDocIds = [...new Set(docIdList)].filter(
            (id) => !excludeDocIds.has(id),
          );

          where.id = { in: finalDocIds };
        }
      } else if (filterType === 'outgoing') {
        if (roleCode === 'ROLE_CUSTOMER') {
          where.createdByUsername = username;
        } else if (
          roleCode === 'ROLE_MANAGER' ||
          roleCode === 'ROLE_DIRECTOR'
        ) {
          // VB đi (TP/Lãnh đạo) = VB mình đã xử lý xong + VB mình đã ký + VB do mình tạo + VB mình đã từ chối
          const processedApprovals = await this.prisma.docApproval.findMany({
            where: {
              approverUsername: username,
              status: { in: ['done', 'delegated'] },
            },
            select: { documentId: true },
          });
          const historyRejections = await this.prisma.docHistory.findMany({
            where: {
              username,
              action: {
                in: [
                  'reject',
                  'reject_sign',
                  'reject_review',
                  'reject_approve',
                ],
              },
            },
            select: { documentId: true },
          });
          const createdDocuments = await this.prisma.document.findMany({
            where: {
              createdByUsername: username,
              status: { not: 'draft' },
              deletedAt: null,
            },
            select: { id: true },
          });
          const publishedByMe = await this.prisma.docPublish.findMany({
            where: { publishedByUsername: username },
            select: { documentId: true },
          });

          const docIds = [
            ...processedApprovals.map((a) => a.documentId),
            ...historyRejections.map((h) => h.documentId),
            ...createdDocuments.map((d) => d.id),
            ...publishedByMe.map((p) => p.documentId),
          ];
          where.id = { in: [...new Set(docIds)] };
        } else {
          // VB đi = VB do mình tạo + VB mình đã từng xử lý (xong/chuyển ký) + VB mình đã từ chối
          const approvals = await this.prisma.docApproval.findMany({
            where: {
              approverUsername: username,
              status: { in: ['done', 'delegated'] },
            },
            select: { documentId: true },
          });
          const historyRejections = await this.prisma.docHistory.findMany({
            where: {
              username,
              action: {
                in: [
                  'reject',
                  'reject_sign',
                  'reject_review',
                  'reject_approve',
                ],
              },
            },
            select: { documentId: true },
          });
          const createdDocuments = await this.prisma.document.findMany({
            where: {
              createdByUsername: username,
              status: { not: 'draft' },
              deletedAt: null,
            },
            select: { id: true },
          });
          const publishedByMe = await this.prisma.docPublish.findMany({
            where: { publishedByUsername: username },
            select: { documentId: true },
          });

          const docIds = [
            ...approvals.map((a) => a.documentId),
            ...historyRejections.map((h) => h.documentId),
            ...createdDocuments.map((d) => d.id),
            ...publishedByMe.map((p) => p.documentId),
          ];

          where.id = { in: [...new Set(docIds)] };
        }
      }
    }

    const [data, total] = await Promise.all([
      this.prisma.document.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          DocumentType: true,
          ReceiverDepartment: {
            select: {
              id: true,
              name: true,
            },
          },
          DocPublish: {
            select: {
              distributionScope: true,
              distributionList: true,
            },
          },
        },
      }),
      this.prisma.document.count({ where }),
    ]);

    const docIds = data
      .map((d: any) => Number(d?.id))
      .filter((id) => Number.isFinite(id));

    let enrichedData: any[] = data;

    if (docIds.length > 0) {
      const [
        signatureRows,
        publishRows,
        overdueRows,
        pendingOverdueRows,
        myApprovalRows,
      ] = await Promise.all([
        this.prisma.docSignature.findMany({
          where: {
            documentId: { in: docIds },
            isConfirmed: true,
            isDraft: false,
          },
          select: {
            documentId: true,
            signTime: true,
            createdAt: true,
            signerUsername: true,
          },
          orderBy: [
            { documentId: 'asc' },
            { signTime: 'desc' },
            { createdAt: 'desc' },
          ],
        }),
        this.prisma.docPublish.findMany({
          where: { documentId: { in: docIds } },
          select: {
            documentId: true,
            publishedAt: true,
            publishDate: true,
            publishNumber: true,
            publishedByUsername: true,
          },
        }),
        this.prisma.docHistory.findMany({
          where: {
            documentId: { in: docIds },
            action: 'overdue',
          },
          select: {
            documentId: true,
            createdAt: true,
            username: true,
          },
          orderBy: [{ documentId: 'asc' }, { createdAt: 'desc' }],
        }),
        this.prisma.docApproval.findMany({
          where: {
            documentId: { in: docIds },
            status: 'waiting',
            deadline: { not: null },
          },
          select: {
            documentId: true,
            deadline: true,
            approverUsername: true,
            WorkflowStep: { select: { stepName: true, actionType: true } },
          },
          orderBy: [
            { documentId: 'asc' },
            { deadline: 'asc' },
            { createdAt: 'desc' },
          ],
        }),
        username
          ? this.prisma.docApproval.findMany({
              where: {
                documentId: { in: docIds },
                approverUsername: username,
                status: { in: ['done', 'delegated'] },
              },
              select: {
                documentId: true,
                actedAt: true,
                createdAt: true,
                action: true,
                WorkflowStep: { select: { stepName: true, actionType: true } },
              },
              orderBy: [
                { documentId: 'asc' },
                { actedAt: 'desc' },
                { createdAt: 'desc' },
              ],
            })
          : Promise.resolve([] as any[]),
      ]);

      const toWorkflowActionLabel = (
        actionType?: string | null,
        stepName?: string | null,
      ) => {
        const normalized = String(actionType ?? '').toLowerCase();
        if (normalized === 'sign') {
          return stepName ? `Thời điểm ký số (${stepName})` : 'Thời điểm ký số';
        }

        if (normalized === 'approve' || normalized === 'review') {
          return stepName
            ? `Thời điểm ký duyệt (${stepName})`
            : 'Thời điểm ký duyệt';
        }

        return stepName
          ? `Thời điểm xử lý bước (${stepName})`
          : 'Thời điểm xử lý bước';
      };

      const toWorkflowActionKind = (actionType?: string | null) => {
        const normalized = String(actionType ?? '').toLowerCase();
        return normalized === 'sign' ? 'digital_sign' : 'workflow_sign';
      };

      const signatureByDoc = new Map<
        number,
        { signTime: Date | null; createdAt: Date; signerName?: string | null }
      >();
      signatureRows.forEach((row) => {
        if (!signatureByDoc.has(row.documentId)) {
          signatureByDoc.set(row.documentId, {
            signTime: row.signTime,
            createdAt: row.createdAt,
            signerName: row.signerUsername,
          });
        }
      });

      const publishByDoc = new Map<
        number,
        {
          publishedAt: Date;
          publishDate: Date;
          publishNumber?: string | null;
          publisherName?: string | null;
        }
      >();
      publishRows.forEach((row) => {
        publishByDoc.set(row.documentId, {
          publishedAt: row.publishedAt,
          publishDate: row.publishDate,
          publishNumber: row.publishNumber ?? null,
          publisherName: row.publishedByUsername,
        });
      });

      const overdueByDoc = new Map<
        number,
        { overdueAt: Date; actorName?: string | null }
      >();
      overdueRows.forEach((row) => {
        if (!overdueByDoc.has(row.documentId)) {
          overdueByDoc.set(row.documentId, {
            overdueAt: row.createdAt,
            actorName: row.username,
          });
        }
      });

      const pendingOverdueByDoc = new Map<
        number,
        {
          deadline: Date | null;
          approverName?: string | null;
          stepName?: string | null;
          actionType?: string | null;
        }
      >();
      pendingOverdueRows.forEach((row: any) => {
        if (!pendingOverdueByDoc.has(row.documentId)) {
          pendingOverdueByDoc.set(row.documentId, {
            deadline: row.deadline ?? null,
            approverName: row.approverUsername ?? null,
            stepName: row.WorkflowStep?.stepName ?? null,
            actionType: row.WorkflowStep?.actionType ?? null,
          });
        }
      });

      const myApprovalByDoc = new Map<
        number,
        {
          actedAt: Date | null;
          createdAt: Date;
          action?: string | null;
          stepName?: string | null;
          actionType?: string | null;
        }
      >();
      myApprovalRows.forEach((row: any) => {
        if (!myApprovalByDoc.has(row.documentId)) {
          myApprovalByDoc.set(row.documentId, {
            actedAt: row.actedAt ?? null,
            createdAt: row.createdAt,
            action: row.action ?? null,
            stepName: row.WorkflowStep?.stepName ?? null,
            actionType: row.WorkflowStep?.actionType ?? null,
          });
        }
      });

      enrichedData = data.map((doc: any) => {
        const status = String(doc?.status ?? '').toLowerCase();
        const signInfo = signatureByDoc.get(doc.id);
        const publishInfo = publishByDoc.get(doc.id);
        const overdueInfo = overdueByDoc.get(doc.id);
        const pendingOverdueInfo = pendingOverdueByDoc.get(doc.id);
        const myApprovalInfo = myApprovalByDoc.get(doc.id);

        const signedAt = signInfo?.signTime ?? signInfo?.createdAt ?? null;
        const publishedAt = publishInfo?.publishedAt ?? null;
        const publishDate = publishInfo?.publishDate ?? null;
        const publishNumber = publishInfo?.publishNumber ?? null;
        const overdueAt = overdueInfo?.overdueAt ?? null;
        const myWorkflowActedAt =
          myApprovalInfo?.actedAt ?? myApprovalInfo?.createdAt ?? null;
        const myWorkflowActionLabel = toWorkflowActionLabel(
          myApprovalInfo?.actionType,
          myApprovalInfo?.stepName,
        );
        const myWorkflowActionKind = toWorkflowActionKind(
          myApprovalInfo?.actionType,
        );

        let actionAt: Date | null = null;
        let actionBy: string | null = null;
        let actionLabel: string | null = null;
        let actionKind: string | null = null;

        if (status === 'signed') {
          if (signedAt) {
            actionAt = signedAt;
            actionBy = signInfo?.signerName ?? null;
            actionLabel = 'Thời điểm ký số';
            actionKind = 'digital_sign';
          } else if (myWorkflowActedAt) {
            actionAt = myWorkflowActedAt;
            actionBy = null;
            actionLabel = myWorkflowActionLabel;
            actionKind = myWorkflowActionKind;
          }
        } else if (status === 'published') {
          actionAt = publishedAt ?? publishDate;
          actionBy = publishInfo?.publisherName ?? null;
          actionLabel = 'Thời điểm ban hành';
          actionKind = 'publish';
        } else if (status === 'overdue') {
          actionAt = overdueAt ?? pendingOverdueInfo?.deadline ?? null;
          actionBy =
            pendingOverdueInfo?.approverName ??
            overdueInfo?.actorName ??
            'Hệ thống';
          actionLabel = pendingOverdueInfo?.stepName
            ? `Quá hạn tại bước: ${pendingOverdueInfo.stepName}`
            : 'Thời điểm quá hạn';
          actionKind = 'overdue_step';
        }

        return {
          ...doc,
          signedAt,
          latestSignedAt: signedAt,
          latestSignerName: signInfo?.signerName ?? null,
          publishedAt,
          publishDate,
          publishNumber,
          publishedByName: publishInfo?.publisherName ?? null,
          overdueAt,
          overdueByName: overdueInfo?.actorName ?? null,
          overdueStepName: pendingOverdueInfo?.stepName ?? null,
          overdueStepActionType: pendingOverdueInfo?.actionType ?? null,
          overdueApproverName: pendingOverdueInfo?.approverName ?? null,
          myWorkflowActionType: myApprovalInfo?.actionType ?? null,
          myWorkflowStepName: myApprovalInfo?.stepName ?? null,
          myWorkflowActedAt,
          myWorkflowActionLabel,
          myWorkflowActionKind,
          actionAt,
          actionBy,
          actionLabel,
          actionKind,
        };
      });
    }

    // List không còn Prisma relation Creator (users → user_roles/username).
    // Hydrate Creator.fullName từ Bravo theo createdByUsername.
    const creatorUsernames = Array.from(
      new Set(
        enrichedData
          .map((doc: any) => String(doc?.createdByUsername ?? '').trim())
          .filter(Boolean),
      ),
    );
    if (creatorUsernames.length > 0) {
      const bravoContacts =
        await this.bravoEmployees.findContactsByUsernames(creatorUsernames);
      enrichedData = enrichedData.map((doc: any) => {
        const username = String(doc?.createdByUsername ?? '').trim();
        if (!username) return { ...doc, Creator: null };
        const contact = bravoContacts.get(username.toLowerCase());
        const fullName = contact?.fullName?.trim() || username;
        return {
          ...doc,
          Creator: {
            username,
            fullName,
            displayName: fullName,
            email: contact?.email ?? null,
          },
        };
      });
    }

    return {
      data: enrichedData,
      metadata: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  private async findPrivatePublishedDocumentIdsForUser(
    username: string,
    branchId?: number | null,
  ): Promise<number[]> {
    const normalized = username.trim().toLowerCase();
    if (!normalized) return [];

    const rows = await this.prisma.docPublish.findMany({
      where: {
        branchId: branchId ?? undefined,
        distributionScope: 'private',
        Document: {
          deletedAt: null,
          status: { in: ['published', 'overdue'] },
        },
      },
      select: { documentId: true, publishedByUsername: true },
    });
    if (rows.length === 0) return [];

    const matched: number[] = [];
    for (const row of rows) {
      const { usernames } =
        await this.publishingService.resolveAllPublishRecipients(
          row.documentId,
          branchId ?? 0,
          row.publishedByUsername ?? '',
        );
      if (
        usernames.some(
          (recipient) => recipient.trim().toLowerCase() === normalized,
        )
      ) {
        matched.push(row.documentId);
      }
    }
    return matched;
  }

  /**
   * Người nhận văn bản upload được xem danh sách nhưng trước đây bị chặn
   * ở findOne — khớp quyền list (public / đã nhận thông báo / recipient).
   */
  private async canUserViewUploadedDocument(
    doc: {
      id: number;
      specificAssignees?: unknown;
      receiverDepartmentId?: number | null;
      receiverBravoDepartmentId?: number | null;
      receiverDepartmentIds?: unknown;
      receiverBravoDepartmentIds?: unknown;
    },
    username: string,
  ): Promise<boolean> {
    if (this.isPublicUploadedAudience(doc)) {
      return true;
    }

    const normalizedUsername = username.trim().toLowerCase();
    const rawRecipientTokens: string[] = [];
    const rawUsernames = (doc.specificAssignees as any)
      ?.__uploadRecipientUsernames;
    const rawLegacyIds = (doc.specificAssignees as any)
      ?.__uploadRecipientUserIds;
    if (Array.isArray(rawUsernames)) {
      for (const value of rawUsernames) {
        const token = String(value ?? '').trim();
        if (token) rawRecipientTokens.push(token);
      }
    }
    if (Array.isArray(rawLegacyIds)) {
      for (const value of rawLegacyIds) {
        const token = String(value ?? '').trim();
        if (token) rawRecipientTokens.push(token);
      }
    }
    if (rawRecipientTokens.length > 0) {
      const recipients =
        await this.resolveUploadRecipientUsernames(rawRecipientTokens);
      if (
        recipients.some(
          (recipient) => recipient.trim().toLowerCase() === normalizedUsername,
        )
      ) {
        return true;
      }
    }

    const notified = await this.prisma.notification.findFirst({
      where: {
        username,
        referenceType: 'document',
        referenceId: doc.id,
      },
      select: { id: true },
    });
    return Boolean(notified);
  }

  private async canUserViewDocument(
    doc: {
      id: number;
      branchId: number;
      createdByUsername: string;
      specificAssignees?: unknown;
      status?: string;
      receiverDepartmentId?: number | null;
      receiverBravoDepartmentId?: number | null;
      receiverDepartmentIds?: unknown;
      receiverBravoDepartmentIds?: unknown;
    },
    username: string,
    roleCode?: string,
  ): Promise<boolean> {
    if (!username) return false;
    const normalizedUsername = username.trim().toLowerCase();
    const seesEveryDocument = isCompanyWideDocumentAdminUsername(username);
    if (
      doc.createdByUsername?.trim().toLowerCase() === normalizedUsername ||
      seesEveryDocument
    ) {
      return true;
    }
    const viewerMeta = this.extractViewerMeta(doc.specificAssignees);
    if (
      viewerMeta.usernames.some(
        (item) => item.toLowerCase() === normalizedUsername,
      )
    ) {
      return true;
    }
    const [approval, signature, publish] = await Promise.all([
      this.prisma.docApproval.findFirst({
        where: { documentId: doc.id, approverUsername: username },
        select: { id: true },
      }),
      this.prisma.docSignature.findFirst({
        where: { documentId: doc.id, signerUsername: username },
        select: { id: true },
      }),
      this.prisma.docPublish.findFirst({
        where: { documentId: doc.id, publishedByUsername: username },
        select: { id: true },
      }),
    ]);
    if (approval || signature || publish) return true;

    if (doc.status === 'uploaded') {
      return this.canUserViewUploadedDocument(doc, username);
    }

    if (doc.status === 'published' || doc.status === 'overdue') {
      const publishRow = await this.prisma.docPublish.findUnique({
        where: { documentId: doc.id },
        select: { publishedByUsername: true },
      });
      const { usernames } =
        await this.publishingService.resolveAllPublishRecipients(
          doc.id,
          doc.branchId,
          publishRow?.publishedByUsername ?? doc.createdByUsername,
        );
      return usernames.some(
        (recipient) => recipient.trim().toLowerCase() === normalizedUsername,
      );
    }

    return false;
  }

  async findOne(
    id: number,
    options?: { skipRepair?: boolean; username?: string; roleCode?: string },
  ) {
    const doc = await this.prisma.document.findUnique({
      where: { id },
      include: {
        DocumentType: true,
        Workflow: {
          include: {
            WorkflowSteps: {
              where: { stepOrder: { gt: 0 } },
              orderBy: { stepOrder: 'asc' },
              include: { Assignees: { orderBy: { signOrder: 'asc' } } },
            },
          },
        },
        DocAttachments: { where: { deletedAt: null } },
        DocApprovals: {
          orderBy: { createdAt: 'asc' },
        },
        DocSignatures: {
          orderBy: { signTime: 'asc' },
        },
        DocHistories: {
          orderBy: { createdAt: 'desc' },
        },
        DocPublish: true,
        ReceiverDepartment: { select: { name: true } },
      },
    });
    if (!doc) throw new NotFoundException(`Document #${id} not found`);
    if (options?.username) {
      const allowed = await this.canUserViewDocument(
        {
          id: doc.id,
          branchId: doc.branchId,
          createdByUsername: doc.createdByUsername,
          specificAssignees: doc.specificAssignees,
          status: doc.status,
          receiverDepartmentId: doc.receiverDepartmentId,
          receiverBravoDepartmentId: doc.receiverBravoDepartmentId,
          receiverDepartmentIds: doc.receiverDepartmentIds,
          receiverBravoDepartmentIds: doc.receiverBravoDepartmentIds,
        },
        options.username,
        options.roleCode,
      );
      if (!allowed) {
        throw new ForbiddenException('Bạn không có quyền xem văn bản này');
      }
    }
    if (!options?.skipRepair) {
      const repairedRecalled = await this.repairLegacyRecalledDocument(id);
      const repaired = await this.repairSubmitterDuplicateWaitingStep(id);
      if (repairedRecalled || repaired) {
        return this.findOne(id, {
          skipRepair: true,
          username: options?.username,
          roleCode: options?.roleCode,
        });
      }
    }
    const enriched = await this.enrichDocumentDepartmentLabels(doc as any);
    const withActors = await this.hydrateDocumentActors(enriched);
    return this.normalizeDocumentAttachmentNames(
      this.normalizeDocumentHistoryActors(withActors),
    );
  }

  /** Gắn fullName/email cho Creator / Approver / Signer / lịch sử từ Bravo. */
  private async hydrateDocumentActors<T extends Record<string, any>>(
    doc: T,
  ): Promise<T> {
    const usernames: string[] = [];
    const push = (value?: string | null) => {
      const username = String(value ?? '').trim();
      if (username) usernames.push(username);
    };

    push(doc.createdByUsername);
    for (const approval of doc.DocApprovals ?? []) {
      push(approval.approverUsername);
      push(approval.delegatedToUsername);
    }
    for (const signature of doc.DocSignatures ?? []) {
      push(signature.signerUsername);
    }
    for (const history of doc.DocHistories ?? []) {
      push(history.username);
    }
    if (doc.DocPublish) {
      push(doc.DocPublish.publishedByUsername);
    }

    const unique = Array.from(new Set(usernames));
    if (unique.length === 0) {
      return {
        ...doc,
        Creator: doc.createdByUsername
          ? { username: doc.createdByUsername }
          : null,
      };
    }

    const [bravoContacts, roleRows] = await Promise.all([
      this.bravoEmployees.findContactsByUsernames(unique),
      this.prisma.userRole.findMany({
        where: { username: { in: unique }, deletedAt: null },
        select: {
          username: true,
          Role: { select: { id: true, code: true, name: true } },
        },
      }),
    ]);
    const roleByUsername = new Map(
      roleRows.map((r) => [r.username.toLowerCase(), r.Role]),
    );

    const hydrateFromUsername = (username?: string | null) => {
      const name = String(username ?? '').trim();
      if (!name) return null;
      const contact = bravoContacts.get(name.toLowerCase());
      const fullName = contact?.fullName?.trim() || null;
      const displayName =
        fullName && fullName.toLowerCase() !== name.toLowerCase()
          ? fullName
          : name;
      return {
        username: name,
        fullName: fullName || name,
        displayName,
        email: contact?.email ?? null,
        Role: roleByUsername.get(name.toLowerCase()) ?? null,
      };
    };

    return {
      ...doc,
      Creator: hydrateFromUsername(doc.createdByUsername),
      DocApprovals: (doc.DocApprovals ?? []).map((approval: any) => ({
        ...approval,
        Approver: hydrateFromUsername(approval.approverUsername),
        DelegatedToUser: hydrateFromUsername(approval.delegatedToUsername),
      })),
      DocSignatures: (doc.DocSignatures ?? []).map((signature: any) => ({
        ...signature,
        Signer: hydrateFromUsername(signature.signerUsername),
      })),
      DocHistories: (doc.DocHistories ?? []).map((history: any) => {
        const user = hydrateFromUsername(history.username);
        return {
          ...history,
          User: user,
        };
      }),
      DocPublish: doc.DocPublish
        ? {
            ...doc.DocPublish,
            Publisher: hydrateFromUsername(doc.DocPublish.publishedByUsername),
          }
        : doc.DocPublish,
    };
  }
  private normalizeDocumentHistoryActors<
    T extends {
      DocHistories?: Array<{
        username?: string;
        User?: { username?: string; fullName?: string | null } | null;
      }>;
    },
  >(doc: T): T {
    if (!doc.DocHistories?.length) return doc;
    return {
      ...doc,
      DocHistories: doc.DocHistories.map((h) => ({
        ...h,
        User:
          h.User ??
          (h.username ? { username: h.username, fullName: h.username } : null),
      })),
    };
  }

  private normalizeDocumentAttachmentNames<
    T extends { DocAttachments?: Array<{ fileName: string }> },
  >(doc: T): T {
    if (!doc.DocAttachments?.length) return doc;
    return {
      ...doc,
      DocAttachments: doc.DocAttachments.map((att) => ({
        ...att,
        fileName: maybeFixMojibakeFileName(att.fileName),
      })),
    };
  }

  private async enrichDocumentDepartmentLabels<
    T extends {
      createdByUsername?: string | null;
      Creator?: {
        bravoDepartmentNames?: unknown;
        Department?: { name?: string | null } | null;
      } | null;
      ReceiverDepartment?: { name?: string | null } | null;
      receiverBravoDepartmentId?: number | null;
      specificAssignees?: unknown;
    },
  >(doc: T) {
    let creatorDepartmentName =
      doc.Creator?.Department?.name?.trim() || undefined;
    if (!creatorDepartmentName && doc.createdByUsername) {
      const deptId = await resolveUserDepartmentId(
        this.prisma,
        doc.createdByUsername,
      );
      if (deptId) {
        const dept = await this.prisma.department.findUnique({
          where: { id: deptId },
          select: { name: true },
        });
        creatorDepartmentName = dept?.name?.trim() || undefined;
      }
    }
    if (!creatorDepartmentName && doc.createdByUsername) {
      const bravoOrg = await this.bravoEmployees.findOrgByUsernameOrEmail(
        doc.createdByUsername,
      );
      creatorDepartmentName = bravoOrg?.departmentName?.trim() || undefined;
    }

    const isPublicAudience =
      (doc.specificAssignees as any)?.__uploadAudience === 'public';

    let receiverDepartmentName = isPublicAudience
      ? 'Tất cả mọi người'
      : doc.ReceiverDepartment?.name?.trim() || undefined;
    if (!receiverDepartmentName && doc.receiverBravoDepartmentId) {
      receiverDepartmentName =
        (await this.departments.resolveBravoDepartmentName(
          doc.receiverBravoDepartmentId,
        )) ?? undefined;
    }
    if (!receiverDepartmentName && !isPublicAudience) {
      receiverDepartmentName = creatorDepartmentName;
    }

    return {
      ...doc,
      creatorDepartmentName,
      receiverDepartmentName,
    };
  }

  private resolveDefaultReceiverBravoDepartmentId(
    bravoDepartmentIds: unknown,
  ): number | undefined {
    if (!Array.isArray(bravoDepartmentIds)) return undefined;
    for (const raw of bravoDepartmentIds) {
      const id = Number(raw);
      if (Number.isFinite(id) && id > 0) return id;
    }
    return undefined;
  }

  private normalizeReceiverIds(value: unknown): number[] {
    if (!Array.isArray(value)) return [];
    return [
      ...new Set(
        value
          .map((raw) => Number(raw))
          .filter((id) => Number.isFinite(id) && id > 0),
      ),
    ];
  }

  async create(
    dto: CreateDocumentDto,
    createdByUsername: string,
    branchId: number,
    hints?: {
      departmentName?: string | null;
      bravoDepartmentId?: number | null;
    },
  ) {
    const manualNumber = String(dto.documentNumber ?? '').trim();
    const autoGenerate = !manualNumber;

    if (manualNumber) {
      await this.assertDocumentNumberAvailable(
        branchId,
        manualNumber,
        undefined,
        {
          releaseReusable: true,
        },
      );
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      const documentNumber = autoGenerate
        ? await this.generateDocumentNumberByRule(
            branchId,
            dto.documentTypeId,
            createdByUsername,
            hints,
          )
        : manualNumber;

      try {
        const receiverDepartmentIds = this.normalizeReceiverIds(
          dto.receiverDepartmentIds,
        );
        const receiverBravoDepartmentIds = this.normalizeReceiverIds(
          dto.receiverBravoDepartmentIds,
        );
        const receiverDepartmentId: number | undefined =
          dto.receiverDepartmentId ?? receiverDepartmentIds[0];
        let receiverBravoDepartmentId: number | undefined =
          dto.receiverBravoDepartmentId ?? receiverBravoDepartmentIds[0];
        const receiverWasExplicitlyProvided =
          Array.isArray(dto.receiverDepartmentIds) ||
          Array.isArray(dto.receiverBravoDepartmentIds) ||
          Array.isArray(dto.uploadRecipientUserIds) ||
          Boolean(dto.uploadAudience);
        const shouldUseCreatorDepartmentFallback =
          !receiverWasExplicitlyProvided;
        if (
          shouldUseCreatorDepartmentFallback &&
          !receiverDepartmentId &&
          !receiverBravoDepartmentId
        ) {
          const creator = await this.prisma.userRole.findUnique({
            where: { username: createdByUsername },
            select: {
              username: true,
            },
          });
          // departmentId / bravoDepartmentIds no longer on UserProfile
          void creator;
          receiverBravoDepartmentId = undefined;
        }

        const finalReceiverDepartmentIds = receiverDepartmentIds.length
          ? receiverDepartmentIds
          : receiverDepartmentId
            ? [receiverDepartmentId]
            : [];
        const finalReceiverBravoDepartmentIds =
          receiverBravoDepartmentIds.length
            ? receiverBravoDepartmentIds
            : receiverBravoDepartmentId
              ? [receiverBravoDepartmentId]
              : [];

        const uploadRecipientTokens = this.extractStringTokens(
          dto.uploadRecipientUserIds,
        );
        const effectiveWindow = this.validateDocumentEffectiveWindow({
          effectiveDate: dto.effectiveDate,
          expiryDate: dto.expiryDate,
          expiryReminderDays: dto.expiryReminderDays,
        });
        const viewerMeta = await this.buildViewerSpecificAssigneesMeta(dto);
        const baseSpecificAssignees =
          dto.specificAssignees && typeof dto.specificAssignees === 'object'
            ? (dto.specificAssignees as Record<string, unknown>)
            : {};
        const specificAssignees = dto.uploadAudience
          ? {
              ...baseSpecificAssignees,
              __uploadAudience: dto.uploadAudience,
              ...(uploadRecipientTokens.length > 0
                ? { __uploadRecipientUsernames: uploadRecipientTokens }
                : {}),
              ...(viewerMeta.viewerBravoDepartmentIds.length > 0
                ? {
                    __viewerBravoDepartmentIds:
                      viewerMeta.viewerBravoDepartmentIds,
                  }
                : {}),
              ...(viewerMeta.viewerUserTokens.length > 0
                ? { __viewerUserIds: viewerMeta.viewerUserTokens }
                : {}),
              ...(viewerMeta.viewerUsernames.length > 0
                ? { __viewerUsernames: viewerMeta.viewerUsernames }
                : {}),
            }
          : uploadRecipientTokens.length > 0
            ? {
                ...baseSpecificAssignees,
                __uploadRecipientUsernames: uploadRecipientTokens,
                ...(viewerMeta.viewerBravoDepartmentIds.length > 0
                  ? {
                      __viewerBravoDepartmentIds:
                        viewerMeta.viewerBravoDepartmentIds,
                    }
                  : {}),
                ...(viewerMeta.viewerUserTokens.length > 0
                  ? { __viewerUserIds: viewerMeta.viewerUserTokens }
                  : {}),
                ...(viewerMeta.viewerUsernames.length > 0
                  ? { __viewerUsernames: viewerMeta.viewerUsernames }
                  : {}),
              }
            : {
                ...baseSpecificAssignees,
                ...(viewerMeta.viewerBravoDepartmentIds.length > 0
                  ? {
                      __viewerBravoDepartmentIds:
                        viewerMeta.viewerBravoDepartmentIds,
                    }
                  : {}),
                ...(viewerMeta.viewerUserTokens.length > 0
                  ? { __viewerUserIds: viewerMeta.viewerUserTokens }
                  : {}),
                ...(viewerMeta.viewerUsernames.length > 0
                  ? { __viewerUsernames: viewerMeta.viewerUsernames }
                  : {}),
              };

        this.assertRestrictedConfidentialityScope({
          confidentiality: dto.confidentiality,
          uploadAudience: dto.uploadAudience,
          receiverBravoDepartmentIds: finalReceiverBravoDepartmentIds,
          receiverBravoDepartmentId,
          receiverDepartmentIds: finalReceiverDepartmentIds,
          receiverDepartmentId,
          uploadRecipientUserIds: uploadRecipientTokens,
          viewerBravoDepartmentIds: viewerMeta.viewerBravoDepartmentIds,
          viewerUserIds: [
            ...viewerMeta.viewerUserTokens,
            ...viewerMeta.viewerUsernames,
          ],
        });

        const doc = await this.prisma.document.create({
          data: {
            title: dto.title,
            documentNumber,
            documentTypeId: dto.documentTypeId,
            workflowId: dto.workflowId,
            content: dto.content,
            urgency: dto.urgency,
            confidentiality: dto.confidentiality,
            effectiveDate: effectiveWindow.effectiveDate,
            expiryDate: effectiveWindow.expiryDate,
            expiryReminderDays: effectiveWindow.expiryReminderDays,
            receiverDepartmentId,
            receiverBravoDepartmentId,
            receiverDepartmentIds: jsonInput(finalReceiverDepartmentIds),
            receiverBravoDepartmentIds: jsonInput(
              finalReceiverBravoDepartmentIds,
            ),
            contractValue: dto.contractValue,
            specificAssignees: jsonInput(specificAssignees),
            stepInitialSignOverrides: jsonInput(dto.stepInitialSignOverrides),
            createdByUsername,
            branchId,
            status: 'draft',
          },
        });

        await this.attachOfficeDraftToDocument({
          documentId: doc.id,
          branchId,
          username: createdByUsername,
          officeDraftKey: dto.officeDraftKey,
          title: dto.title,
        });

        void this.systemLog
          .createLog({
            username: createdByUsername,
            branchId,
            action: 'DOC_CREATE',
            module: 'documents',
            description: `Tạo văn bản mới #${doc.id}: ${doc.title}`,
            severity: 'info',
            requestMethod: 'POST',
            requestUrl: '/api/v1/documents',
          })
          .catch(() => undefined);

        return doc;
      } catch (err) {
        if (autoGenerate && this.isDocumentNumberTakenError(err)) {
          continue;
        }
        if (this.isDocumentNumberTakenError(err)) {
          throw new BadRequestException(
            `Số/ký hiệu văn bản "${manualNumber}" đã tồn tại trong hệ thống. Vui lòng chọn số khác hoặc để trống để tự sinh.`,
          );
        }
        throw err;
      }
    }

    throw new BadRequestException(
      'Không thể sinh số văn bản mới do trùng lặp. Vui lòng thử lại sau vài giây.',
    );
  }

  async update(id: number, dto: UpdateDocumentDto, username: string) {
    const doc = await this.findOne(id);
    if (doc.createdByUsername !== username) {
      throw new ForbiddenException('Chỉ người tạo văn bản mới được chỉnh sửa');
    }
    if (!['draft', 'rejected', 'uploaded'].includes(doc.status)) {
      throw new BadRequestException(
        'Chỉ được sửa văn bản ở trạng thái Nháp, Upload hoặc Bị từ chối',
      );
    }
    if (dto.documentNumber !== undefined) {
      const nextNumber = String(dto.documentNumber ?? '').trim();
      if (nextNumber && nextNumber !== doc.documentNumber) {
        await this.assertDocumentNumberAvailable(doc.branchId, nextNumber, id, {
          releaseReusable: true,
        });
      }
    }
    const documentData: Prisma.DocumentUpdateInput = {};
    if (dto.title !== undefined) documentData.title = dto.title;
    if (dto.documentNumber !== undefined) {
      documentData.documentNumber = dto.documentNumber;
    }
    if (dto.documentTypeId !== undefined) {
      documentData.DocumentType = { connect: { id: dto.documentTypeId } };
    }
    if (dto.workflowId !== undefined) {
      documentData.Workflow = dto.workflowId
        ? { connect: { id: dto.workflowId } }
        : { disconnect: true };
    }
    if (dto.content !== undefined) documentData.content = dto.content;
    if (dto.urgency !== undefined) documentData.urgency = dto.urgency;
    if (dto.confidentiality !== undefined) {
      documentData.confidentiality = dto.confidentiality;
    }
    const effectiveWindow = this.validateDocumentEffectiveWindow({
      effectiveDate:
        dto.effectiveDate !== undefined ? dto.effectiveDate : doc.effectiveDate,
      expiryDate:
        dto.expiryDate !== undefined ? dto.expiryDate : doc.expiryDate,
      expiryReminderDays:
        dto.expiryReminderDays !== undefined
          ? dto.expiryReminderDays
          : doc.expiryReminderDays,
    });
    if (dto.effectiveDate !== undefined) {
      documentData.effectiveDate = effectiveWindow.effectiveDate;
    }
    if (dto.expiryDate !== undefined) {
      documentData.expiryDate = effectiveWindow.expiryDate;
    }
    if (dto.expiryReminderDays !== undefined) {
      documentData.expiryReminderDays = effectiveWindow.expiryReminderDays;
    }
    if (dto.receiverDepartmentId !== undefined) {
      documentData.ReceiverDepartment = dto.receiverDepartmentId
        ? { connect: { id: dto.receiverDepartmentId } }
        : { disconnect: true };
    }
    if (dto.receiverDepartmentIds !== undefined) {
      const receiverDepartmentIds = this.normalizeReceiverIds(
        dto.receiverDepartmentIds,
      );
      documentData.receiverDepartmentIds = jsonInput(receiverDepartmentIds);
      documentData.ReceiverDepartment = receiverDepartmentIds[0]
        ? { connect: { id: receiverDepartmentIds[0] } }
        : { disconnect: true };
    }
    if (dto.receiverBravoDepartmentId !== undefined) {
      documentData.receiverBravoDepartmentId = dto.receiverBravoDepartmentId;
    }
    if (dto.receiverBravoDepartmentIds !== undefined) {
      const receiverBravoDepartmentIds = this.normalizeReceiverIds(
        dto.receiverBravoDepartmentIds,
      );
      documentData.receiverBravoDepartmentIds = jsonInput(
        receiverBravoDepartmentIds,
      );
      documentData.receiverBravoDepartmentId =
        receiverBravoDepartmentIds[0] ?? null;
    }
    if (dto.contractValue !== undefined) {
      documentData.contractValue = dto.contractValue;
    }
    if (
      dto.uploadAudience !== undefined ||
      dto.uploadRecipientUserIds !== undefined ||
      dto.viewerBravoDepartmentIds !== undefined ||
      dto.viewerUserIds !== undefined
    ) {
      const uploadRecipientTokens = this.extractStringTokens(
        dto.uploadRecipientUserIds,
      );
      const viewerMeta = await this.buildViewerSpecificAssigneesMeta(dto);
      const baseSpecificAssignees =
        dto.specificAssignees && typeof dto.specificAssignees === 'object'
          ? (dto.specificAssignees as Record<string, unknown>)
          : doc.specificAssignees && typeof doc.specificAssignees === 'object'
            ? (doc.specificAssignees as Record<string, unknown>)
            : {};
      documentData.specificAssignees = jsonInput({
        ...baseSpecificAssignees,
        ...(dto.uploadAudience ? { __uploadAudience: dto.uploadAudience } : {}),
        ...(uploadRecipientTokens.length > 0
          ? { __uploadRecipientUsernames: uploadRecipientTokens }
          : dto.uploadRecipientUserIds !== undefined
            ? { __uploadRecipientUsernames: [] }
            : {}),
        ...(viewerMeta.viewerBravoDepartmentIds.length > 0
          ? {
              __viewerBravoDepartmentIds: viewerMeta.viewerBravoDepartmentIds,
            }
          : dto.viewerBravoDepartmentIds !== undefined
            ? { __viewerBravoDepartmentIds: [] }
            : {}),
        ...(viewerMeta.viewerUserTokens.length > 0
          ? { __viewerUserIds: viewerMeta.viewerUserTokens }
          : dto.viewerUserIds !== undefined
            ? { __viewerUserIds: [] }
            : {}),
        ...(viewerMeta.viewerUsernames.length > 0
          ? { __viewerUsernames: viewerMeta.viewerUsernames }
          : dto.viewerBravoDepartmentIds !== undefined ||
              dto.viewerUserIds !== undefined
            ? { __viewerUsernames: [] }
            : {}),
      });
    } else if (dto.specificAssignees !== undefined) {
      documentData.specificAssignees = jsonInput(dto.specificAssignees);
    }
    if (dto.stepInitialSignOverrides !== undefined) {
      documentData.stepInitialSignOverrides = jsonInput(
        dto.stepInitialSignOverrides,
      );
    }

    const existingAssignees =
      doc.specificAssignees && typeof doc.specificAssignees === 'object'
        ? (doc.specificAssignees as Record<string, unknown>)
        : {};
    const existingViewer = this.extractViewerMeta(doc.specificAssignees);
    const effectiveReceiverBravoIds =
      dto.receiverBravoDepartmentIds !== undefined
        ? this.normalizeReceiverIds(dto.receiverBravoDepartmentIds)
        : this.normalizeReceiverIds([
            ...this.normalizeReceiverIds(doc.receiverBravoDepartmentIds),
            ...(doc.receiverBravoDepartmentId
              ? [doc.receiverBravoDepartmentId]
              : []),
          ]);
    const effectiveReceiverDeptIds =
      dto.receiverDepartmentIds !== undefined
        ? this.normalizeReceiverIds(dto.receiverDepartmentIds)
        : this.normalizeReceiverIds([
            ...this.normalizeReceiverIds(doc.receiverDepartmentIds),
            ...(doc.receiverDepartmentId ? [doc.receiverDepartmentId] : []),
          ]);
    const effectiveUploadRecipients =
      dto.uploadRecipientUserIds !== undefined
        ? dto.uploadRecipientUserIds
        : (existingAssignees.__uploadRecipientUsernames ??
          existingAssignees.__uploadRecipientUserIds);
    const effectiveViewerBravoIds =
      dto.viewerBravoDepartmentIds !== undefined
        ? this.normalizeReceiverIds(dto.viewerBravoDepartmentIds)
        : existingViewer.bravoDepartmentIds;
    const effectiveViewerUserIds =
      dto.viewerUserIds !== undefined
        ? dto.viewerUserIds
        : [...existingViewer.userTokens, ...existingViewer.usernames];

    this.assertRestrictedConfidentialityScope({
      confidentiality:
        dto.confidentiality !== undefined
          ? dto.confidentiality
          : doc.confidentiality,
      uploadAudience:
        dto.uploadAudience !== undefined
          ? dto.uploadAudience
          : (existingAssignees.__uploadAudience as string | undefined),
      receiverBravoDepartmentIds: effectiveReceiverBravoIds,
      receiverBravoDepartmentId:
        dto.receiverBravoDepartmentId !== undefined
          ? dto.receiverBravoDepartmentId
          : doc.receiverBravoDepartmentId,
      receiverDepartmentIds: effectiveReceiverDeptIds,
      receiverDepartmentId:
        dto.receiverDepartmentId !== undefined
          ? dto.receiverDepartmentId
          : doc.receiverDepartmentId,
      uploadRecipientUserIds: effectiveUploadRecipients,
      viewerBravoDepartmentIds: effectiveViewerBravoIds,
      viewerUserIds: effectiveViewerUserIds,
    });

    let updated;
    try {
      updated = await this.prisma.document.update({
        where: { id },
        data: documentData,
      });
    } catch (err) {
      if (this.isDocumentNumberTakenError(err)) {
        throw new BadRequestException(
          `Số/ký hiệu văn bản "${String(dto.documentNumber ?? '').trim()}" đã tồn tại trong hệ thống.`,
        );
      }
      throw err;
    }

    await this.attachOfficeDraftToDocument({
      documentId: id,
      branchId: doc.branchId,
      username: doc.createdByUsername,
      officeDraftKey: dto.officeDraftKey,
      title: dto.title ?? doc.title,
    });

    void this.systemLog
      .createLog({
        username: undefined,
        branchId: doc.branchId ?? undefined,
        action: 'DOC_UPDATE',
        module: 'documents',
        description: `Cập nhật văn bản #${id}: ${doc.title}`,
        severity: 'info',
        requestMethod: 'PUT',
        requestUrl: `/api/v1/documents/${id}`,
      })
      .catch(() => undefined);

    return updated;
  }

  async remove(id: number, username?: string, roleCode?: string) {
    const doc = await this.findOne(id);
    const isPrivilegedAdmin =
      roleCode === 'ROLE_ADMIN' && isCompanyWideDocumentAdminUsername(username);
    if (!isPrivilegedAdmin && !['draft', 'uploaded'].includes(doc.status)) {
      throw new BadRequestException(
        'Chỉ được xóa văn bản ở trạng thái Nháp hoặc Upload',
      );
    }
    if (!isPrivilegedAdmin && username && doc.createdByUsername !== username) {
      throw new ForbiddenException('Bạn không có quyền xóa văn bản này');
    }
    const removed = await this.prisma.document.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    void this.systemLog
      .createLog({
        username,
        branchId: doc.branchId ?? undefined,
        action: 'DOC_DELETE',
        module: 'documents',
        description: `Xóa (soft) văn bản #${id}: ${doc.title}`,
        severity: 'warning',
        requestMethod: 'DELETE',
        requestUrl: `/api/v1/documents/${id}`,
      })
      .catch(() => undefined);

    return removed;
  }

  async submit(id: number, username: string, branchId?: number) {
    const doc = await this.prisma.document.findUnique({
      where: { id },
      include: {
        DocAttachments: { where: { deletedAt: null } },
        Workflow: {
          include: {
            WorkflowSteps: {
              where: { stepOrder: { gt: 0 } },
              orderBy: { stepOrder: 'asc' },
              include: { Assignees: { orderBy: { signOrder: 'asc' } } },
            },
          },
        },
      },
    });
    if (!doc) throw new NotFoundException(`Document #${id} not found`);
    if (!['draft', 'rejected'].includes(doc.status)) {
      throw new BadRequestException(
        'Chỉ trình ký văn bản ở trạng thái Nháp hoặc Bị từ chối',
      );
    }
    if (doc.createdByUsername !== username) {
      throw new ForbiddenException('Chỉ người tạo văn bản mới được trình ký');
    }

    const workflowSteps = doc.Workflow?.WorkflowSteps ?? [];
    const hasPdfSignStep = workflowSteps.some(
      (s) => s.actionType === 'approve' || s.actionType === 'sign',
    );

    // 0. Validation PDF / HTML for ký duyệt + ký số
    const pdfFiles =
      doc.DocAttachments?.filter(
        (a) =>
          a.fileName.toLowerCase().endsWith('.pdf') ||
          a.filePath.toLowerCase().endsWith('.pdf'),
      ) ?? [];

    let hasSigningPdf = pdfFiles.length > 0;
    if (hasPdfSignStep) {
      try {
        const refreshed = await this.refreshSigningPdfFromLatestDocx({
          documentId: id,
          username,
          branchId: doc.branchId,
          documentNumber: doc.documentNumber,
          title: doc.title,
        });
        if (refreshed) hasSigningPdf = true;
      } catch (err) {
        if (!hasSigningPdf) throw err;
      }
    }

    if (hasPdfSignStep && !hasSigningPdf) {
      // Nếu tạo VB bằng HTML mà workflow có bước ký duyệt/ký số:
      // render HTML -> PDF attachment để các bước ký theo PDF hoạt động.
      await this.ensurePdfAttachmentFromHtml({
        documentId: id,
        username,
        branchId: doc.branchId,
        html: doc.content ?? '',
        documentNumber: doc.documentNumber,
        title: doc.title,
      });
      // Re-check attachments in-memory by querying (đảm bảo nhất quán).
      const updated = await this.prisma.docAttachment.findMany({
        where: { documentId: id, deletedAt: null, fileType: 'pdf' },
        select: { id: true, fileName: true, filePath: true },
      });
      if (!updated || updated.length === 0) {
        throw new BadRequestException(
          'Không thể tạo PDF từ HTML cho luồng ký duyệt/ký số. Vui lòng kiểm tra nội dung HTML và thử lại.',
        );
      }
    }

    if (!doc.Workflow || doc.Workflow.WorkflowSteps.length === 0) {
      throw new BadRequestException(
        'Văn bản chưa được gán quy trình phê duyệt',
      );
    }

    // 1. Check conditions (e.g., contract value)
    const contractValue = (doc as any).contractValue || 0;
    for (const step of doc.Workflow.WorkflowSteps) {
      const conds = step.conditions as any;
      if (conds?.minValue && contractValue < conds.minValue) {
        throw new BadRequestException(
          `Văn bản không thỏa mãn điều kiện để chuyển sang bước "${step.stepName}". ` +
            `Giá trị hợp đồng (${contractValue.toLocaleString('vi-VN')} VNĐ) phải lớn hơn hoặc bằng ` +
            `${Number(conds.minValue).toLocaleString('vi-VN')} VNĐ.`,
        );
      }
    }

    // 2. Validate recipient vs. workflow (simple check)
    if (doc.receiverDepartmentId) {
      const receiverDept = await this.prisma.department.findUnique({
        where: { id: doc.receiverDepartmentId },
        select: { type: true, name: true },
      });
      if (receiverDept && ['board', 'block'].includes(receiverDept.type)) {
        // If recipient is board/block, check if workflow has any department_head steps
        const hasDeptHeadStep = doc.Workflow.WorkflowSteps.some(
          (s) => s.assigneeType === 'department_head',
        );
        if (hasDeptHeadStep) {
          // Note: In a real app we might just warn, but user said "thông báo... để chọn cho đúng"
          // We can allow it but maybe the user wants a strict check. I'll make it a warning/error for now as requested.
          // console.warn(`Recipient is ${receiverDept.name} but workflow requires Department Head approval.`);
        }
      }
    }

    const steps = doc.Workflow.WorkflowSteps;
    const submitStep = steps.find((s) => s.actionType === 'submit') ?? steps[0];
    const roleCtx = await loadSubmitterStepFilterContext(this.prisma, username);
    const nextStep = await findNextWorkflowStepForSubmitter(
      steps,
      submitStep.stepOrder,
      {
        createdByUsername: username,
        specificAssignees: (doc as any).specificAssignees as
          | Record<string, string>
          | undefined,
        roleCtx,
      },
      (step) =>
        this.resolveAssignee(
          step,
          branchId!,
          username,
          doc.receiverDepartmentId,
          (doc as any).specificAssignees,
        ),
    );

    branchId = doc.branchId;

    if (!nextStep) {
      throw new BadRequestException(
        'Quy trình không có bước tiếp theo sau trình ký',
      );
    }

    const statusMap: Record<string, string> = {
      review: 'reviewing',
      approve: 'reviewing',
      initial_sign: 'initial_signing',
      sign: 'signing',
      publish: 'publishing',
    };
    const nextStatus =
      statusMap[
        resolveSigningStatusKey(
          nextStep.actionType,
          nextStep.conditions,
          getDocumentStepInitialSignOverrides(doc),
          nextStep.id,
        )
      ] ?? 'submitted';

    const txOps: any[] = [
      this.prisma.document.update({
        where: { id },
        data: {
          status: nextStatus,
          submittedAt: new Date(),
          currentStep: nextStep.stepOrder,
        },
      }),
      this.prisma.docHistory.create({
        data: {
          branchId: doc.branchId,
          documentId: id,
          username,
          action: 'submit',
          description: `Trình ký văn bản, chuyển sang bước "${nextStep.stepName}"`,
        },
      }),
    ];

    // Support sub-assignees: if the next step has Assignees, use the first one
    const subAssignees = nextStep.Assignees ?? [];
    let assigneeId: string | null;
    let deadlineHours: number | null | undefined;
    let subLabel = '';

    if (subAssignees.length > 0) {
      const firstSub = subAssignees[0];
      // Ưu tiên specificAssignees theo id bước chính (nextStep.id), kể cả khi bước có Assignees ký tuần tự.
      // UI lưu mapping theo WorkflowStep.id, không theo WorkflowStepAssignee.id.
      assigneeId = await this.resolveAssignee(
        { ...firstSub, id: nextStep.id, actionType: nextStep.actionType },
        branchId,
        doc.createdByUsername,
        doc.receiverDepartmentId,
        (doc as any).specificAssignees,
      );
      deadlineHours = firstSub.deadlineHours;
      subLabel = ` (1/${subAssignees.length})`;
    } else {
      assigneeId = await this.resolveAssignee(
        nextStep,
        branchId,
        doc.createdByUsername,
        doc.receiverDepartmentId,
        (doc as any).specificAssignees,
      );
      deadlineHours = nextStep.deadlineHours;
    }

    const deadline = deadlineHours
      ? new Date(Date.now() + deadlineHours * 60 * 60 * 1000)
      : null;

    if (!assigneeId) {
      throw new BadRequestException(
        `Không tìm thấy người xử lý phù hợp cho bước "${nextStep.stepName}". Vui lòng kiểm tra lại sơ đồ tổ chức hoặc cấu hình luồng.`,
      );
    }

    txOps.push(
      this.prisma.docApproval.create({
        data: {
          branchId: doc.branchId,
          documentId: id,
          stepId: nextStep.id,
          approverUsername: assigneeId,
          action: 'pending',
          status: 'waiting',
          deadline,
        },
      }),
    );

    const notifTypeMap: Record<string, string> = {
      review: 'approval',
      approve: 'signature',
      initial_sign: 'signature',
      sign: 'signature',
      publish: 'publish',
    };
    const notificationActionKey = resolveSigningStatusKey(
      nextStep.actionType,
      nextStep.conditions,
      getDocumentStepInitialSignOverrides(doc),
      nextStep.id,
    );
    const notificationActionLabelMap: Record<string, string> = {
      review: 'xét duyệt',
      approve: 'ký duyệt',
      initial_sign: 'ký nháy',
      sign: 'ký số',
      publish: 'ban hành',
    };
    const notificationActionLabel =
      notificationActionLabelMap[notificationActionKey] ??
      (nextStep.stepName ?? nextStep.actionType).toLowerCase();
    const notificationActionTitle =
      notificationActionLabel.charAt(0).toUpperCase() +
      notificationActionLabel.slice(1);
    txOps.push(
      this.prisma.notification.create({
        data: {
          branchId: doc.branchId,
          username: assigneeId,
          title: `Văn bản cần ${notificationActionTitle}${subLabel}`,
          message: `Văn bản "${doc.title}" đang chờ bạn ${notificationActionLabel}`,
          type: notifTypeMap[notificationActionKey] ?? 'info',
          mobileType: mobileTypeForStep(notificationActionKey),
          referenceType: 'document',
          referenceId: id,
        },
      }),
    );

    await this.prisma.$transaction(txOps);

    void this.approvalsService.notifyWorkflowOnSubmit({
      doc: {
        id,
        documentNumber: doc.documentNumber,
        title: doc.title,
        branchId: doc.branchId,
        createdByUsername: doc.createdByUsername,
      },
      steps,
      specificAssignees: (doc as any).specificAssignees as
        | Record<string, string>
        | undefined,
      receiverDepartmentId: doc.receiverDepartmentId,
      currentAssigneeId: assigneeId,
      currentStep: nextStep,
    });

    void this.systemLog
      .createLog({
        username,
        branchId: doc.branchId ?? undefined,
        action: 'DOC_SUBMIT',
        module: 'documents',
        description: `Trình ký văn bản #${id}: ${doc.title}, chuyển sang bước "${nextStep.stepName}"`,
        severity: 'info',
        requestMethod: 'POST',
        requestUrl: `/api/v1/documents/${id}/submit`,
      })
      .catch(() => undefined);

    return { message: 'Trình ký văn bản thành công' };
  }

  async recall(id: number, username: string, dto: RecallDocumentDto) {
    const reason = dto.reason?.trim();
    if (!reason) {
      throw new BadRequestException('Vui lòng nhập lý do thu hồi');
    }

    const mode = dto.mode === 'draft' ? 'draft' : 'reopen';
    const toStepOrder = Number(dto.toStepOrder);
    if (
      mode === 'reopen' &&
      (!Number.isFinite(toStepOrder) || toStepOrder < 1)
    ) {
      throw new BadRequestException('Vui lòng chọn bước thu hồi hợp lệ');
    }

    const doc = await this.prisma.document.findUnique({
      where: { id },
      include: {
        Workflow: {
          include: {
            WorkflowSteps: {
              orderBy: { stepOrder: 'asc' },
              include: { Assignees: { orderBy: { signOrder: 'asc' } } },
            },
          },
        },
      },
    });
    if (!doc) throw new NotFoundException(`Document #${id} not found`);

    if (doc.createdByUsername !== username) {
      throw new ForbiddenException(
        'Chỉ người trình mới có thể thu hồi văn bản',
      );
    }

    const recallableStatuses = [
      'submitted',
      'reviewing',
      'approved',
      'initial_signing',
      'signing',
      'signed',
      'publishing',
      'overdue',
    ];
    if (!recallableStatuses.includes(doc.status)) {
      throw new BadRequestException(
        'Chỉ thu hồi được văn bản đang trong luồng, chưa phát hành',
      );
    }

    const processingApproval = await this.prisma.docApproval.findFirst({
      where: { documentId: id, status: 'processing' },
      select: { id: true },
    });
    if (processingApproval) {
      throw new BadRequestException(
        'Văn bản đang được xử lý, vui lòng thử lại sau',
      );
    }

    if (mode === 'draft') {
      const attachments = await this.prisma.docAttachment.findMany({
        where: { documentId: id, deletedAt: null },
        select: { id: true, fileName: true, filePath: true },
      });
      const waitingApprovals = await this.prisma.docApproval.findMany({
        where: { documentId: id, status: { in: ['waiting', 'processing'] } },
        select: { approverUsername: true },
      });
      await this.prisma.$transaction([
        this.prisma.docSignature.deleteMany({ where: { documentId: id } }),
        this.prisma.docApproval.deleteMany({ where: { documentId: id } }),
        this.prisma.signingSession.deleteMany({ where: { documentId: id } }),
        ...buildRevertSignedAttachmentOps({
          prisma: this.prisma,
          attachments,
          uploadedByUsername: username,
          versionsToRevert: 99,
        }),
        this.prisma.document.update({
          where: { id },
          data: {
            status: 'draft',
            currentStep: 0,
            submittedAt: null,
            rejectionReason: null,
          },
        }),
        this.prisma.docHistory.create({
          data: {
            branchId: doc.branchId,
            documentId: id,
            username,
            action: 'recall',
            description: `Thu hồi về Nháp để chỉnh sửa: ${reason}`,
          },
        }),
      ]);

      for (const approverUsername of [
        ...new Set(
          waitingApprovals.map((a) => a.approverUsername).filter(Boolean),
        ),
      ]) {
        if (approverUsername === username) continue;
        await this.prisma.notification.create({
          data: {
            branchId: doc.branchId,
            username: approverUsername,
            title: `Văn bản bị thu hồi: ${doc.documentNumber}`,
            message: `Người trình đã thu hồi văn bản "${doc.title}" về Nháp. Lý do: ${reason}`,
            type: 'warning',
            referenceType: 'document',
            referenceId: id,
          },
        });
      }

      return { message: 'Đã thu hồi văn bản về Nháp' };
    }

    const steps = doc.Workflow?.WorkflowSteps ?? [];
    const targetStep = steps.find((s) => s.stepOrder === toStepOrder);
    if (!targetStep) {
      throw new BadRequestException(
        `Không tìm thấy bước stepOrder=${toStepOrder}`,
      );
    }

    const currentStepOrder = doc.currentStep ?? 0;
    if (toStepOrder > currentStepOrder) {
      throw new BadRequestException(
        'Chỉ thu hồi về bước hiện tại hoặc bước đã đi qua',
      );
    }

    const waitingApprovals = await this.prisma.docApproval.findMany({
      where: {
        documentId: id,
        status: { in: ['waiting', 'processing'] },
      },
      select: { approverUsername: true, stepId: true },
    });

    const affectedApprovals = await this.prisma.docApproval.findMany({
      where: {
        documentId: id,
        WorkflowStep: { stepOrder: { gte: toStepOrder } },
      },
      select: { approverUsername: true, stepId: true, status: true },
    });

    const notifyUserIds = [
      ...new Set(
        [...waitingApprovals, ...affectedApprovals]
          .map((a) => a.approverUsername)
          .filter(Boolean),
      ),
    ];

    const stampActionTypes = new Set(['sign', 'approve', 'initial_sign']);
    const completedStampSteps = await this.prisma.docApproval.findMany({
      where: {
        documentId: id,
        status: 'done',
        action: { notIn: ['reset', 'submit', 'sent_back', 'rejected'] },
        WorkflowStep: {
          stepOrder: { gte: toStepOrder },
          actionType: { in: [...stampActionTypes] },
        },
      },
      select: { stepId: true },
      distinct: ['stepId'],
    });
    const versionsToRevert = completedStampSteps.length;

    const attachments = await this.prisma.docAttachment.findMany({
      where: { documentId: id, deletedAt: null },
      select: { id: true, fileName: true, filePath: true },
    });

    if (targetStep.actionType === 'submit') {
      throw new BadRequestException('Bước trình ký dùng cách thu hồi về Nháp');
    }

    const txOps: any[] = [];

    // Drop open approvals / sessions first
    txOps.push(
      this.prisma.docApproval.deleteMany({
        where: {
          documentId: id,
          status: { in: ['waiting', 'processing'] },
        },
      }),
      this.prisma.signingSession.deleteMany({
        where: { documentId: id },
      }),
    );

    // Remove approvals on steps after the target
    const futureStepIds = steps
      .filter((s) => s.stepOrder > toStepOrder)
      .map((s) => s.id);
    if (futureStepIds.length > 0) {
      const futureApprovals = await this.prisma.docApproval.findMany({
        where: { documentId: id, stepId: { in: futureStepIds } },
        select: { approverUsername: true },
      });
      const futureSignerUsernames = [
        ...new Set(futureApprovals.map((a) => a.approverUsername)),
      ];
      if (futureSignerUsernames.length > 0) {
        txOps.push(
          this.prisma.docSignature.deleteMany({
            where: {
              documentId: id,
              signerUsername: { in: futureSignerUsernames },
            },
          }),
        );
      }
      txOps.push(
        this.prisma.docApproval.deleteMany({
          where: { documentId: id, stepId: { in: futureStepIds } },
        }),
      );
    }

    const subAssignees = targetStep.Assignees ?? [];
    let reopenAssignee: string | null;
    let reopenDeadlineHours: number | null | undefined;
    if (subAssignees.length > 0) {
      const firstSub = subAssignees[0];
      reopenAssignee = await this.resolveAssignee(
        { ...firstSub, id: targetStep.id, actionType: targetStep.actionType },
        doc.branchId,
        doc.createdByUsername,
        doc.receiverDepartmentId,
        (doc as any).specificAssignees,
      );
      reopenDeadlineHours = firstSub.deadlineHours;
    } else {
      reopenAssignee = await this.resolveAssignee(
        targetStep,
        doc.branchId,
        doc.createdByUsername,
        doc.receiverDepartmentId,
        (doc as any).specificAssignees,
      );
      reopenDeadlineHours = targetStep.deadlineHours;
    }
    if (!reopenAssignee) {
      throw new BadRequestException(
        `Không tìm thấy người xử lý cho bước "${targetStep.stepName}"`,
      );
    }
    const reopenDeadline = reopenDeadlineHours
      ? new Date(Date.now() + reopenDeadlineHours * 60 * 60 * 1000)
      : null;
    const reopenStatus =
      STATUS_MAP[
        resolveSigningStatusKey(
          targetStep.actionType,
          targetStep.conditions,
          getDocumentStepInitialSignOverrides(doc),
          targetStep.id,
        )
      ] ?? 'submitted';

    {
      const latestTargetDone = await this.prisma.docApproval.findFirst({
        where: { documentId: id, stepId: targetStep.id, status: 'done' },
        orderBy: { actedAt: 'desc' },
        select: { approverUsername: true, deadline: true },
      });
      const returnApproverId = latestTargetDone?.approverUsername ?? null;

      // Xóa hẳn chữ ký của người/các người từng gắn với bước đích
      // (không để lại draft — nếu chỉ reset isDraft, UI vẫn hiện "đã đặt").
      const targetApproverRows = await this.prisma.docApproval.findMany({
        where: { documentId: id, stepId: targetStep.id },
        select: { approverUsername: true },
      });
      const targetApproverUsernames = [
        ...new Set(
          [
            ...targetApproverRows.map((a) => a.approverUsername),
            ...(returnApproverId ? [returnApproverId] : []),
          ].filter(Boolean),
        ),
      ];
      if (targetApproverUsernames.length > 0) {
        txOps.push(
          this.prisma.docSignature.deleteMany({
            where: {
              documentId: id,
              signerUsername: { in: targetApproverUsernames },
            },
          }),
        );
      }

      txOps.push(
        this.prisma.docApproval.updateMany({
          where: {
            documentId: id,
            stepId: targetStep.id,
            status: 'done',
            action: { notIn: ['reset', 'submit'] },
          },
          data: { action: 'reset' },
        }),
      );

      if (versionsToRevert > 0) {
        txOps.push(
          ...buildRevertSignedAttachmentOps({
            prisma: this.prisma,
            attachments,
            uploadedByUsername: username,
            versionsToRevert,
          }),
        );
      }

      txOps.push(
        this.prisma.docApproval.deleteMany({
          where: {
            documentId: id,
            status: { in: ['waiting', 'processing'] },
          },
        }),
        this.prisma.docApproval.create({
          data: {
            branchId: doc.branchId,
            documentId: id,
            stepId: targetStep.id,
            approverUsername: reopenAssignee,
            action: 'pending',
            status: 'waiting',
            deadline: reopenDeadline,
          },
        }),
        this.prisma.document.update({
          where: { id },
          data: {
            status: reopenStatus,
            currentStep: targetStep.stepOrder,
            rejectionReason: null,
          },
        }),
        this.prisma.docHistory.create({
          data: {
            branchId: doc.branchId,
            documentId: id,
            username,
            action: 'resubmit_overdue',
            description: `Thu hồi và trình lại từ bước "${targetStep.stepName}": ${reason}`,
          },
        }),
      );

      await this.prisma.$transaction(txOps);
    }

    for (const approverUsername of notifyUserIds) {
      if (
        approverUsername === username ||
        approverUsername === reopenAssignee
      ) {
        continue;
      }
      await this.prisma.notification.create({
        data: {
          branchId: doc.branchId,
          username: approverUsername,
          title: `Văn bản bị thu hồi: ${doc.documentNumber}`,
          message: `Người trình đã thu hồi văn bản "${doc.title}" và mở lại bước "${targetStep.stepName}". Lý do: ${reason}`,
          type: 'warning',
          referenceType: 'document',
          referenceId: id,
        },
      });
    }
    if (reopenAssignee && reopenAssignee !== username) {
      await this.prisma.notification.create({
        data: {
          branchId: doc.branchId,
          username: reopenAssignee,
          title: `Văn bản cần xử lý lại: ${doc.documentNumber}`,
          message: `Văn bản "${doc.title}" được trình lại ở bước "${targetStep.stepName}". Lý do: ${reason}`,
          type: 'info',
          referenceType: 'document',
          referenceId: id,
        },
      });
    }

    void this.systemLog
      .createLog({
        username,
        branchId: doc.branchId ?? undefined,
        action: 'DOC_RECALL',
        module: 'documents',
        description: `Thu hồi văn bản #${id} về bước ${toStepOrder} (${targetStep.stepName}): ${doc.title}. Lý do: ${reason}`,
        severity: 'info',
        requestMethod: 'POST',
        requestUrl: `/api/v1/documents/${id}/recall`,
      })
      .catch(() => undefined);

    return {
      message: `Thu hồi văn bản thành công`,
    };
  }

  async extendApprovalDeadline(
    documentId: number,
    approvalId: number,
    username: string,
    roleCode: string | undefined,
    dto: ExtendDeadlineDto,
  ) {
    const hasNewDeadline = !!dto.newDeadline;
    const hasExtendHours = dto.extendHours != null;
    if (hasNewDeadline === hasExtendHours) {
      throw new BadRequestException(
        'Vui lòng chọn đúng một trong hai: thời hạn mới hoặc số giờ gia hạn',
      );
    }

    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
    });
    if (!doc) throw new NotFoundException(`Document #${documentId} not found`);

    const isPrivilegedAdmin =
      roleCode === 'ROLE_ADMIN' && isCompanyWideDocumentAdminUsername(username);
    if (
      doc.createdByUsername?.trim().toLowerCase() !==
        username.trim().toLowerCase() &&
      !isPrivilegedAdmin
    ) {
      throw new ForbiddenException(
        'Chỉ người trình hoặc quản trị viên mới có thể gia hạn deadline',
      );
    }

    const approval = await this.prisma.docApproval.findFirst({
      where: { id: approvalId, documentId },
      include: { WorkflowStep: true },
    });
    if (!approval) {
      throw new NotFoundException(
        `Không tìm thấy bước ký #${approvalId} của văn bản #${documentId}`,
      );
    }
    if (approval.status !== 'waiting') {
      throw new BadRequestException(
        'Chỉ gia hạn được deadline của bước đang chờ xử lý',
      );
    }

    const now = new Date();
    let newDeadline: Date;
    if (hasNewDeadline) {
      newDeadline = new Date(dto.newDeadline as string);
      if (Number.isNaN(newDeadline.getTime()) || newDeadline <= now) {
        throw new BadRequestException(
          'Thời hạn mới phải là một thời điểm hợp lệ trong tương lai',
        );
      }
    } else {
      const base =
        approval.deadline && approval.deadline > now ? approval.deadline : now;
      newDeadline = new Date(
        base.getTime() + (dto.extendHours as number) * 60 * 60 * 1000,
      );
    }

    const oldDeadline = approval.deadline;
    const txOps: any[] = [
      this.prisma.docApproval.update({
        where: { id: approval.id },
        data: { deadline: newDeadline },
      }),
    ];

    if (doc.status === 'overdue') {
      const targetStatus =
        STATUS_MAP[
          resolveSigningStatusKey(
            approval.WorkflowStep.actionType,
            approval.WorkflowStep.conditions,
            getDocumentStepInitialSignOverrides(doc),
            approval.WorkflowStep.id,
          )
        ] ?? 'reviewing';
      txOps.push(
        this.prisma.document.update({
          where: { id: documentId },
          data: { status: targetStatus },
        }),
      );
    }

    const formatDeadline = (value: Date | null | undefined) =>
      value
        ? value.toLocaleString('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            hour12: false,
          })
        : 'chưa đặt';

    txOps.push(
      this.prisma.docHistory.create({
        data: {
          branchId: doc.branchId,
          documentId,
          username,
          action: 'extend_deadline',
          description: `Gia hạn deadline bước "${approval.WorkflowStep.stepName}" từ ${formatDeadline(oldDeadline)} sang ${formatDeadline(newDeadline)}`,
        },
      }),
    );

    await this.prisma.$transaction(txOps);

    if (approval.approverUsername !== username) {
      await this.prisma.notification.create({
        data: {
          branchId: doc.branchId,
          username: approval.approverUsername,
          title: `Gia hạn deadline: ${doc.documentNumber}`,
          message: `Deadline xử lý văn bản "${doc.title}" tại bước "${approval.WorkflowStep.stepName}" đã được gia hạn đến ${newDeadline.toLocaleString('vi-VN')}.`,
          type: 'info',
          referenceType: 'document',
          referenceId: documentId,
        },
      });
    }

    void this.systemLog
      .createLog({
        username,
        branchId: doc.branchId ?? undefined,
        action: 'DOC_EXTEND_DEADLINE',
        module: 'documents',
        description: `Gia hạn deadline bước "${approval.WorkflowStep.stepName}" của văn bản #${documentId} đến ${newDeadline.toISOString()}`,
        severity: 'info',
        requestMethod: 'POST',
        requestUrl: `/api/v1/documents/${documentId}/approvals/${approvalId}/extend-deadline`,
      })
      .catch(() => undefined);

    return {
      message: `Gia hạn deadline bước "${approval.WorkflowStep.stepName}" thành công`,
      deadline: newDeadline,
    };
  }

  async publishDirectly(id: number, username: string, branchId: number) {
    const doc = await this.prisma.document.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        branchId: true,
        title: true,
        documentNumber: true,
      },
    });

    if (!doc) throw new NotFoundException(`Document #${id} not found`);
    if (doc.status !== 'draft') {
      throw new BadRequestException(
        'Chỉ có thể ban hành văn bản ở trạng thái Nháp',
      );
    }

    const effectiveBranchId = doc.branchId ?? branchId;

    const result = await this.publishingService.autoPublishOnWorkflowComplete(
      id,
      username,
      effectiveBranchId,
    );

    if (!result.published) {
      throw new BadRequestException(
        result.reason === 'not_found'
          ? 'Không tìm thấy văn bản'
          : 'Ban hành văn bản thất bại',
      );
    }

    void this.systemLog
      .createLog({
        username,
        branchId: effectiveBranchId,
        action: 'DOC_PUBLISH',
        module: 'documents',
        description: `Ban hành trực tiếp văn bản #${id}: ${doc.title}`,
        severity: 'info',
        requestMethod: 'POST',
        requestUrl: `/api/v1/documents/${id}/publish-directly`,
      })
      .catch(() => undefined);

    return { message: 'Ban hành văn bản thành công' };
  }

  private async resolveAssignee(
    step: {
      id?: number;
      assigneeType: string;
      assigneeId: string | null;
      actionType?: string;
    },
    branchId: number,
    creatorUsername?: string,
    receiverDepartmentId?: number | null,
    specificAssignees?: any,
  ): Promise<string | null> {
    // Check specific assignee override (stepId mapping)
    if (step.id && specificAssignees && specificAssignees[step.id]) {
      const overrideUserId = String(specificAssignees[step.id]);
      const requiredPerm = step.actionType
        ? STEP_ACTION_PERMISSION_MAP[step.actionType]
        : null;
      if (!requiredPerm) return overrideUserId;
      const eligible = await this.prisma.userRole.findFirst({
        where: {
          username: overrideUserId,
          status: 'active',
          deletedAt: null,
          Role: {
            RolePermissions: {
              some: { Permission: { code: requiredPerm } },
            },
          },
        },
        select: { username: true },
      });
      return eligible?.username ?? null;
    }

    if (
      !step.assigneeId &&
      !['block_head', 'tgd', 'ptgd', 'department_head'].includes(
        step.assigneeType,
      )
    )
      return null;

    if (step.assigneeType === 'user') {
      return step.assigneeId;
    }

    if (step.assigneeType === 'position') {
      const requiredPerm = step.actionType
        ? STEP_ACTION_PERMISSION_MAP[step.actionType]
        : null;
      return resolveUsernameByPositionId(this.prisma, this.bravoEmployees, {
        positionId: Number(step.assigneeId),
        branchId,
        requiredPermission: requiredPerm,
      });
    }

    if (step.assigneeType === 'role') {
      // Use receiverDepartmentId if provided, otherwise use creator's department
      const targetDepartmentId =
        receiverDepartmentId ??
        (creatorUsername
          ? await resolveUserDepartmentId(this.prisma, creatorUsername)
          : null);

      if (targetDepartmentId) {
        const sameDeptUser = await findUserInDepartmentByRole(this.prisma, {
          branchId,
          roleId: Number(step.assigneeId),
          departmentId: targetDepartmentId,
        });
        if (sameDeptUser) return sameDeptUser;
      }
      // Some roles (e.g., director) should be resolved globally within a branch,
      // not tied to receiverDepartmentId/creator.departmentId.
      const role = await this.prisma.role.findUnique({
        where: { id: Number(step.assigneeId) },
        select: { code: true },
      });
      const isGlobalRole = role?.code === 'ROLE_DIRECTOR';
      if (isGlobalRole) {
        const anyBranchRoleUser = await this.prisma.userRole.findFirst({
          where: {
            roleId: Number(step.assigneeId),
            status: 'active',
            deletedAt: null,
            Role: { OR: [{ branchId }, { branchId: null }] },
          },
          select: { username: true },
        });
        return anyBranchRoleUser?.username ?? null;
      }

      return null;
    }

    if (step.assigneeType === 'department_head') {
      // Nếu admin đã cấu hình "Trưởng phòng cụ thể" (assigneeId = departmentId),
      // phải ưu tiên assigneeId trước để không bị ghi đè theo nơi nhận/phòng ban người tạo.
      const creatorDeptId = creatorUsername
        ? await resolveUserDepartmentId(this.prisma, creatorUsername)
        : null;
      const deptId =
        (step.assigneeId ? Number(step.assigneeId) : null) ??
        receiverDepartmentId ??
        creatorDeptId ??
        null;
      if (!deptId) return null;
      return resolveDepartmentHeadUserId(this.prisma, {
        branchId,
        departmentId: deptId,
      });
    }

    if (step.assigneeType === 'block_head') {
      const creatorDeptId = creatorUsername
        ? await resolveUserDepartmentId(this.prisma, creatorUsername)
        : null;

      // If admin configured a specific block head department (step.assigneeId),
      // prioritize it; otherwise fallback to receiver department, then creator's department.
      const startDeptId =
        receiverDepartmentId ??
        (step.assigneeId ? Number(step.assigneeId) : null) ??
        creatorDeptId;

      if (!startDeptId) return null;

      let currentDeptId: number | null = startDeptId;
      while (currentDeptId) {
        const dept = await this.prisma.department.findUnique({
          where: { id: currentDeptId },
          select: {
            id: true,
            type: true,
            managerUsername: true,
            parentId: true,
          },
        });
        if (!dept) break;
        if (dept.type === 'block') return dept.managerUsername;
        currentDeptId = dept.parentId;
      }
      return null;
    }

    if (step.assigneeType === 'tgd') {
      const dept = await this.prisma.department.findFirst({
        where: { branchId, code: 'DEPT_TGD' },
        select: { managerUsername: true },
      });
      return dept?.managerUsername ?? null;
    }

    if (step.assigneeType === 'ptgd') {
      // Logic: If assigneeId is provided, use it as a specific PTGD department ID (DEPT_PTGD_1/2)
      // Otherwise, find any PTGD in the branch
      const deptId = step.assigneeId ? Number(step.assigneeId) : null;
      if (deptId) {
        const dept = await this.prisma.department.findUnique({
          where: { id: deptId },
          select: { managerUsername: true },
        });
        return dept?.managerUsername ?? null;
      }
      const dept = await this.prisma.department.findFirst({
        where: { branchId, code: { startsWith: 'DEPT_PTGD' } },
        select: { managerUsername: true },
      });
      return dept?.managerUsername ?? null;
    }

    return null;
  }

  async uploadAttachments(
    id: number,
    files: any[],
    username: string,
    branchId: number,
    zonesMap?: Record<string, any[]>,
  ) {
    const doc = await this.prisma.document.findUnique({ where: { id } });
    if (!doc) throw new NotFoundException(`Document #${id} not found`);

    const sizeSetting = await this.prisma.systemSetting.findFirst({
      where: { branchId: null, group: 'general', key: 'maxFileSize' },
    });
    const maxMB = sizeSetting?.value ? Number(sizeSetting.value) : 1024;
    const maxSizeBytes = maxMB * 1024 * 1024;

    for (const file of files) {
      if (file.size > maxSizeBytes) {
        const displayName = decodeUploadedFileName(file.originalname);
        throw new BadRequestException(
          `Dung lượng file "${displayName}" vượt quá dung lượng tối đa cho phép (${maxMB}MB)`,
        );
      }
    }

    const draftStatuses = ['draft', 'rejected', 'uploaded'];
    const signingStatuses = [
      'submitted',
      'reviewing',
      'initial_signing',
      'signing',
      'publishing',
      'overdue',
    ];

    if (draftStatuses.includes(doc.status)) {
      if (doc.createdByUsername !== username) {
        throw new BadRequestException(
          'Chỉ người tạo mới có thể tải lên tệp đính kèm',
        );
      }
    } else if (signingStatuses.includes(doc.status)) {
      const waitingApproval = await this.prisma.docApproval.findFirst({
        where: {
          documentId: id,
          approverUsername: username,
          status: 'waiting',
        },
        select: { id: true },
      });
      if (!waitingApproval) {
        throw new BadRequestException(
          'Chỉ người đang được phân công xử lý bước hiện tại mới được tải tệp bổ sung',
        );
      }
    } else {
      throw new BadRequestException(
        'Không thể thêm tệp đính kèm ở trạng thái văn bản hiện tại',
      );
    }

    const attachments = files.map((file) => {
      const fileName = decodeUploadedFileName(file.originalname);
      return {
        branchId: doc.branchId,
        documentId: id,
        fileName,
        filePath: `/uploads/documents/${file.filename}`,
        fileSize: BigInt(file.size),
        fileType: extname(fileName).substring(1).toLowerCase() || 'unknown',
        mimeType: file.mimetype,
        fileHash: file.filename, // Using filename as hash for simplicity
        uploadedByUsername: username,
        signatureZones: jsonInput(
          this.normalizeSignatureZones(
            zonesMap?.[fileName] ?? zonesMap?.[file.originalname] ?? undefined,
          ),
        ),
      };
    });

    await this.prisma.docAttachment.createMany({
      data: attachments,
    });

    const isSignerSupplement = !['draft', 'rejected', 'uploaded'].includes(
      doc.status,
    );

    void this.systemLog
      .createLog({
        username,
        branchId: doc.branchId ?? undefined,
        action: isSignerSupplement
          ? 'DOC_UPLOAD_SUPPORTING_ATTACHMENTS'
          : 'DOC_UPLOAD_ATTACHMENTS',
        module: 'documents',
        description: isSignerSupplement
          ? `Người ký tải lên ${files.length} tệp bổ sung cho văn bản #${id}`
          : `Tải lên ${files.length} tệp đính kèm cho văn bản #${id}`,
        severity: 'info',
        requestMethod: 'POST',
        requestUrl: `/api/v1/documents/${id}/attachments`,
      })
      .catch(() => undefined);

    if (isSignerSupplement) {
      await this.prisma.docHistory.create({
        data: {
          branchId: doc.branchId,
          documentId: id,
          username,
          action: 'upload_attachment',
          description: `Tải lên ${files.length} tệp bổ sung khi xử lý bước: ${files
            .map((f) => decodeUploadedFileName(f.originalname))
            .join(', ')}`,
        },
      });
    }

    // Best-effort: cập nhật `contentText` từ tất cả PDF đính kèm hiện tại.
    try {
      await this.syncContentTextFromPdfAttachments(id);
    } catch {
      // ignore
    }

    return { message: 'Tải tệp đính kèm thành công', count: files.length };
  }

  /**
   * Token người nhận private: username hoặc id số Bravo vB00UserList.
   */
  private async resolveUploadRecipientUsernames(
    tokens: string[],
  ): Promise<string[]> {
    const unique = Array.from(
      new Set(tokens.map((t) => t.trim()).filter(Boolean)),
    );
    if (unique.length === 0) return [];

    const numericIds: number[] = [];
    const usernames = new Set<string>();
    for (const token of unique) {
      if (/^\d+$/.test(token)) {
        const id = Number(token);
        if (id > 0) numericIds.push(id);
      } else {
        usernames.add(token);
      }
    }

    if (numericIds.length > 0) {
      const byId = await this.bravoEmployees.findUsernamesByIds(numericIds);
      for (const username of byId.values()) {
        if (username?.trim()) usernames.add(username.trim());
      }
    }

    return Array.from(usernames);
  }

  private normalizeUploadNotifyRecipient(
    recipient: {
      username: string;
      fullName?: string | null;
      email?: string | null;
      emailSent?: boolean;
      emailEligible?: boolean;
      Role?: { code?: string | null } | null;
    },
    roleByUsername?: Map<string, { code?: string | null } | null>,
  ) {
    const role =
      recipient.Role ??
      (roleByUsername
        ? (roleByUsername.get(recipient.username) ?? null)
        : null);
    const emailEligible =
      recipient.emailEligible ??
      isValidInternalEmailRecipient({
        email: recipient.email,
        Role: role,
      });
    return {
      username: recipient.username,
      id: recipient.username,
      fullName: recipient.fullName?.trim() || recipient.username || null,
      email: recipient.email ?? null,
      emailSent: Boolean(recipient.emailSent),
      emailEligible,
    };
  }

  /**
   * Build upload-notify recipient list.
   * Prefer user_roles casing when present; still include Supplier-only users
   * (identity lives on Supplier — role bridge is optional for email notify).
   */
  private async resolveUploadNotifyRecipients(params: {
    audienceType: 'public' | 'department' | 'private' | 'mixed';
    selectedRecipientUsernames: string[];
  }): Promise<
    Array<{ username: string; Role: { code?: string | null } | null }>
  > {
    if (params.audienceType === 'public') {
      const all = await this.prisma.userRole.findMany({
        where: { deletedAt: null, status: 'active' },
        select: {
          username: true,
          Role: { select: { code: true } },
        },
      });
      return all.map((row) => ({
        username: row.username,
        Role: row.Role ?? null,
      }));
    }

    const selected = Array.from(
      new Set(
        params.selectedRecipientUsernames
          .map((u) => String(u ?? '').trim())
          .filter(Boolean),
      ),
    );
    if (selected.length === 0) return [];

    const roleRows = await this.prisma.userRole.findMany({
      where: {
        deletedAt: null,
        status: 'active',
        OR: selected.map((u) => ({
          username: { equals: u, mode: 'insensitive' as const },
        })),
      },
      select: {
        username: true,
        Role: { select: { code: true } },
      },
    });
    const roleByLower = new Map(
      roleRows.map((row) => [
        row.username.toLowerCase(),
        { username: row.username, Role: row.Role ?? null },
      ]),
    );

    return selected.map((token) => {
      const matched = roleByLower.get(token.toLowerCase());
      return {
        username: matched?.username ?? token,
        Role: matched?.Role ?? null,
      };
    });
  }

  private countEmailEligibleUploadRecipients(
    recipients: Array<{
      username: string;
      fullName?: string | null;
      email?: string | null;
      emailSent?: boolean;
      emailEligible?: boolean;
      Role?: { code?: string | null } | null;
    }>,
    roleByUsername?: Map<string, { code?: string | null } | null>,
  ): number {
    return recipients.filter(
      (recipient) =>
        this.normalizeUploadNotifyRecipient(recipient, roleByUsername)
          .emailEligible,
    ).length;
  }

  private formatUploadNotifyRecipientLabel(recipient: {
    fullName?: string | null;
    username: string;
  }) {
    return recipient.fullName?.trim() || recipient.username;
  }

  private buildUploadNotifyHistoryDescription(params: {
    isReNotify: boolean;
    recipientCount: number;
    emailed: number;
    eligible: number;
    sentLabels: string[];
    failedLabels: string[];
    cumulativeTotal?: number;
  }) {
    const ratio = `${params.emailed}/${params.eligible}`;
    const head = params.isReNotify
      ? `Đã gửi thông báo bổ sung cho ${params.recipientCount} người nhận mới, email thành công ${ratio} người`
      : `Đã gửi thông báo văn bản upload tới ${params.recipientCount} người nhận, email thành công ${ratio} người`;
    const suffix =
      params.isReNotify && params.cumulativeTotal != null
        ? ` (tổng ${params.cumulativeTotal} người đã được thông báo)`
        : '';
    const sentPart =
      params.sentLabels.length > 0
        ? ` Đã gửi: ${params.sentLabels.join(', ')}.`
        : '';
    const failedPart =
      params.failedLabels.length > 0
        ? ` Chưa gửi thành công: ${params.failedLabels.join(', ')}.`
        : '';
    return `${head}${suffix}.${sentPart}${failedPart}`.replace(/\.\./g, '.');
  }

  async notifyUploadedDocument(documentId: number, username: string) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        title: true,
        documentNumber: true,
        branchId: true,
        createdByUsername: true,
        receiverDepartmentId: true,
        receiverDepartmentIds: true,
        receiverBravoDepartmentId: true,
        receiverBravoDepartmentIds: true,
        specificAssignees: true,
      },
    });
    if (!doc) throw new NotFoundException(`Document #${documentId} not found`);
    if (doc.createdByUsername !== username) {
      throw new ForbiddenException(
        'Bạn không có quyền gửi thông báo cho văn bản này',
      );
    }

    await this.markUploadedDocument(documentId, username);

    const previousNotifyHistories = await this.prisma.docHistory.findMany({
      where: { documentId, action: 'upload_notify' },
      orderBy: { createdAt: 'desc' },
      select: { newData: true },
    });
    const isReNotify = previousNotifyHistories.length > 0;
    const previouslyNotifiedByUsername = new Map<
      string,
      {
        username: string;
        fullName: string | null;
        email: string | null;
        emailSent: boolean;
        emailEligible?: boolean;
      }
    >();
    for (const history of previousNotifyHistories) {
      const storedRecipients = (history.newData as any)?.recipients;
      if (!Array.isArray(storedRecipients)) continue;
      for (const recipient of storedRecipients) {
        const recipientUsername = String(
          recipient?.username ?? recipient?.id ?? '',
        ).trim();
        if (!recipientUsername) continue;
        if (!previouslyNotifiedByUsername.has(recipientUsername)) {
          previouslyNotifiedByUsername.set(recipientUsername, {
            username: recipientUsername,
            fullName: recipient?.username ?? null,
            email: recipient?.email ?? null,
            emailSent: Boolean(recipient?.emailSent),
            emailEligible:
              typeof recipient?.emailEligible === 'boolean'
                ? recipient.emailEligible
                : undefined,
          });
        }
      }
    }

    let localDeptIds = Array.from(
      new Set([
        ...(doc.receiverDepartmentId ? [doc.receiverDepartmentId] : []),
        ...parseNumberArray(doc.receiverDepartmentIds),
      ]),
    );
    let bravoDeptIds = Array.from(
      new Set([
        ...(doc.receiverBravoDepartmentId
          ? [doc.receiverBravoDepartmentId]
          : []),
        ...parseNumberArray(doc.receiverBravoDepartmentIds),
      ]),
    );
    if (localDeptIds.length > 0) {
      localDeptIds =
        await this.departments.expandLocalDepartmentIdsWithDescendants(
          localDeptIds,
        );
    }
    if (bravoDeptIds.length > 0) {
      bravoDeptIds =
        await this.departments.expandBravoDepartmentIdsWithDescendants(
          bravoDeptIds,
        );
    }

    const storedUploadAudience = (doc.specificAssignees as any)
      ?.__uploadAudience;
    const rawRecipientTokens: string[] = [];
    const rawUsernames = (doc.specificAssignees as any)
      ?.__uploadRecipientUsernames;
    const rawLegacyIds = (doc.specificAssignees as any)
      ?.__uploadRecipientUserIds;
    if (Array.isArray(rawUsernames)) {
      for (const value of rawUsernames) {
        const token = String(value ?? '').trim();
        if (token) rawRecipientTokens.push(token);
      }
    }
    if (Array.isArray(rawLegacyIds)) {
      for (const value of rawLegacyIds) {
        const token = String(value ?? '').trim();
        if (token) rawRecipientTokens.push(token);
      }
    }
    const recipientTokens = Array.from(new Set(rawRecipientTokens));

    const audienceType = ['public', 'department', 'private', 'mixed'].includes(
      storedUploadAudience,
    )
      ? (storedUploadAudience as 'public' | 'department' | 'private' | 'mixed')
      : recipientTokens.length > 0
        ? 'private'
        : localDeptIds.length === 0 && bravoDeptIds.length === 0
          ? 'public'
          : 'department';

    let selectedRecipientUsernames: string[] = [];
    if (audienceType === 'private' || audienceType === 'mixed') {
      selectedRecipientUsernames =
        await this.resolveUploadRecipientUsernames(recipientTokens);
    }
    if (audienceType === 'department' || audienceType === 'mixed') {
      const deptUsernames = new Set<string>();
      if (localDeptIds.length > 0) {
        const [groupMembers, managedDepts] = await Promise.all([
          this.prisma.departmentGroupMember.findMany({
            where: {
              Group: {
                status: 'active',
                departmentId: { in: localDeptIds },
              },
            },
            select: { username: true },
          }),
          this.prisma.department.findMany({
            where: {
              id: { in: localDeptIds },
              managerUsername: { not: null },
            },
            select: { managerUsername: true },
          }),
        ]);
        for (const m of groupMembers) deptUsernames.add(m.username);
        for (const d of managedDepts) {
          if (d.managerUsername) deptUsernames.add(d.managerUsername);
        }
      }
      if (bravoDeptIds.length > 0) {
        const fromBravo =
          await this.bravoEmployees.findUsernamesByDeptIds(bravoDeptIds);
        for (const u of fromBravo) deptUsernames.add(u);
      }
      selectedRecipientUsernames = Array.from(
        new Set([...selectedRecipientUsernames, ...deptUsernames]),
      );
    }

    if (
      (audienceType === 'private' ||
        audienceType === 'department' ||
        audienceType === 'mixed') &&
      selectedRecipientUsernames.length === 0
    ) {
      await this.prisma.docHistory.create({
        data: {
          branchId: doc.branchId,
          documentId,
          username,
          action: 'upload_notify',
          description:
            audienceType === 'private' || audienceType === 'mixed'
              ? 'Không có người nhận hợp lệ để gửi thông báo văn bản upload'
              : 'Không tìm thấy người thuộc phòng ban nhận để gửi thông báo',
          newData: jsonInput({
            audienceType,
            recipients: [],
            notified: 0,
            emailed: 0,
          }),
        },
      });
      return {
        notified: 0,
        emailed: 0,
        newNotified: 0,
        emailedThisRound: 0,
        recipients: [],
      };
    }

    const allRecipients = await this.resolveUploadNotifyRecipients({
      audienceType,
      selectedRecipientUsernames,
    });
    const roleByUsername = new Map(
      allRecipients.map((recipient) => [
        recipient.username,
        recipient.Role ?? null,
      ]),
    );
    const previouslyNotifiedLower = new Set(
      Array.from(previouslyNotifiedByUsername.keys()).map((u) =>
        u.toLowerCase(),
      ),
    );
    if (allRecipients.length === 0 && previouslyNotifiedByUsername.size === 0) {
      await this.prisma.docHistory.create({
        data: {
          branchId: doc.branchId,
          documentId,
          username,
          action: 'upload_notify',
          description:
            'Không có người nhận phù hợp để gửi thông báo văn bản upload',
          newData: jsonInput({
            audienceType,
            recipients: [],
            notified: 0,
            emailed: 0,
          }),
        },
      });
      return {
        notified: 0,
        emailed: 0,
        newNotified: 0,
        emailedThisRound: 0,
        recipients: [],
      };
    }

    const recipientsToNotify = isReNotify
      ? allRecipients.filter(
          (recipient) =>
            !previouslyNotifiedLower.has(recipient.username.toLowerCase()),
        )
      : allRecipients;

    if (isReNotify && recipientsToNotify.length === 0) {
      const cumulativeRecipients = Array.from(
        previouslyNotifiedByUsername.values(),
      ).map((recipient) =>
        this.normalizeUploadNotifyRecipient(recipient, roleByUsername),
      );
      const cumulativeEmailed = cumulativeRecipients.filter(
        (recipient) => recipient.emailSent,
      ).length;
      const emailEligible =
        this.countEmailEligibleUploadRecipients(cumulativeRecipients);
      return {
        notified: cumulativeRecipients.length,
        emailed: cumulativeEmailed,
        emailEligible,
        newNotified: 0,
        emailedThisRound: 0,
        recipients: cumulativeRecipients,
      };
    }

    const uploaderName =
      (await this.bravoEmployees.displayName(doc.createdByUsername)) ||
      'Người dùng';
    await this.prisma.notification.createMany({
      data: recipientsToNotify.map((recipient) => ({
        branchId: doc.branchId,
        username: recipient.username,
        title: buildDocumentEmailSubject(
          'TẢI LÊN',
          doc.documentNumber,
          isReNotify ? 'có cập nhật người nhận' : 'mới được upload',
        ),
        message: `${uploaderName} đã upload văn bản "${doc.title}".`,
        type: 'info',
        referenceType: 'document',
        referenceId: doc.id,
      })),
      skipDuplicates: true,
    } as any);

    const notifyHistory = await this.prisma.docHistory.create({
      data: {
        branchId: doc.branchId,
        documentId,
        username,
        action: 'upload_notify',
        description: isReNotify
          ? `Đã gửi thông báo bổ sung cho ${recipientsToNotify.length} người nhận mới, email thành công 0 người`
          : `Đã gửi thông báo văn bản upload tới ${recipientsToNotify.length} người nhận, email thành công 0 người`,
        newData: jsonInput({
          audienceType,
          recipients: [],
          notified: 0,
          emailed: 0,
        }),
      },
    });

    let emailedThisRound = 0;
    const emailSentUsernames: string[] = [];
    const newRecipientResults: Array<{
      username: string;
      id: string;
      fullName: string | null;
      email: string | null;
      emailSent: boolean;
      emailEligible: boolean;
    }> = [];
    const bravoContacts = await this.bravoEmployees.findContactsByUsernames([
      ...recipientsToNotify.map((r) => r.username),
      ...(doc.createdByUsername ? [doc.createdByUsername] : []),
    ]);
    const resolveDisplayName = (uname: string | null | undefined) => {
      if (!uname) return null;
      return bravoContacts.get(uname.toLowerCase())?.fullName?.trim() || uname;
    };
    const resolveEmail = (uname: string) =>
      bravoContacts.get(uname.toLowerCase())?.email?.trim() || null;
    const creatorDisplayName =
      resolveDisplayName(doc.createdByUsername) || 'Người dùng';
    for (const recipient of recipientsToNotify) {
      const email = resolveEmail(recipient.username);
      const emailEligible = isValidInternalEmailRecipient({
        email,
        Role: recipient.Role,
      });
      let emailSent = false;
      const displayName =
        resolveDisplayName(recipient.username) || recipient.username;
      if (!emailEligible || !email) {
        newRecipientResults.push(
          this.normalizeUploadNotifyRecipient({
            ...recipient,
            email: null,
            fullName: displayName,
            emailSent: false,
            emailEligible: false,
          }),
        );
        continue;
      }
      const introParagraphs = isReNotify
        ? [
            `${creatorDisplayName} đã cập nhật danh sách nhận văn bản "${doc.title}".`,
            'Bạn có thể mở liên kết bên dưới để xem chi tiết văn bản.',
          ]
        : [
            `${creatorDisplayName} đã upload văn bản "${doc.title}" lên hệ thống.`,
            'Bạn có thể mở liên kết bên dưới để xem chi tiết văn bản.',
          ];
      const uploadSubject = buildDocumentEmailSubject(
        'TẢI LÊN',
        doc.documentNumber,
        isReNotify ? 'có cập nhật người nhận' : 'mới được upload',
      );
      const { subject, html } = buildSigningEmail({
        variant: 'custom',
        recipientName: displayName,
        documentId: doc.id,
        documentNumber: doc.documentNumber,
        documentTitle: doc.title,
        subject: uploadSubject,
        headline: uploadSubject,
        introParagraphs,
        submitterName: creatorDisplayName,
      });
      const ok = await this.mailer
        .sendMail(email, subject, html, doc.branchId ?? undefined)
        .catch(() => false);
      if (ok) {
        emailedThisRound += 1;
        emailSent = true;
        emailSentUsernames.push(recipient.username);
      }
      newRecipientResults.push(
        this.normalizeUploadNotifyRecipient({
          ...recipient,
          email,
          fullName: displayName,
          emailSent,
          emailEligible: true,
        }),
      );
    }

    const cumulativeRecipientMap = new Map<
      string,
      {
        username: string;
        id: string;
        fullName: string | null;
        email: string | null;
        emailSent: boolean;
        emailEligible: boolean;
      }
    >();
    for (const recipient of Array.from(previouslyNotifiedByUsername.values())) {
      cumulativeRecipientMap.set(
        recipient.username,
        this.normalizeUploadNotifyRecipient(recipient, roleByUsername),
      );
    }
    for (const recipient of newRecipientResults) {
      cumulativeRecipientMap.set(recipient.username, recipient);
    }
    for (const recipient of allRecipients) {
      if (!cumulativeRecipientMap.has(recipient.username)) {
        cumulativeRecipientMap.set(
          recipient.username,
          this.normalizeUploadNotifyRecipient(recipient),
        );
      }
    }
    const cumulativeRecipients = Array.from(cumulativeRecipientMap.values());
    const cumulativeEmailed = cumulativeRecipients.filter(
      (recipient) => recipient.emailSent,
    ).length;
    const emailEligible =
      this.countEmailEligibleUploadRecipients(cumulativeRecipients);
    const eligibleThisRound =
      this.countEmailEligibleUploadRecipients(newRecipientResults);
    const sentLabels = newRecipientResults
      .filter((recipient) => recipient.emailSent)
      .map((recipient) => this.formatUploadNotifyRecipientLabel(recipient));
    const failedLabels = newRecipientResults
      .filter((recipient) => !recipient.emailSent)
      .map((recipient) => this.formatUploadNotifyRecipientLabel(recipient));

    if (emailSentUsernames.length > 0) {
      await this.prisma.notification.updateMany({
        where: {
          referenceType: 'document',
          referenceId: doc.id,
          username: { in: emailSentUsernames },
        },
        data: { isEmailSent: true },
      });
    }

    await this.prisma.docHistory.update({
      where: { id: notifyHistory.id },
      data: {
        description: this.buildUploadNotifyHistoryDescription({
          isReNotify,
          recipientCount: recipientsToNotify.length,
          emailed: emailedThisRound,
          eligible: eligibleThisRound,
          sentLabels,
          failedLabels,
          cumulativeTotal: isReNotify ? cumulativeRecipients.length : undefined,
        }),
        newData: jsonInput({
          audienceType,
          recipients: cumulativeRecipients,
          notified: cumulativeRecipients.length,
          emailed: cumulativeEmailed,
          emailEligible,
          newNotified: recipientsToNotify.length,
          emailedThisRound,
          emailEligibleThisRound: eligibleThisRound,
        }),
      },
    });

    return {
      notified: cumulativeRecipients.length,
      emailed: cumulativeEmailed,
      emailEligible,
      newNotified: recipientsToNotify.length,
      emailedThisRound,
      emailEligibleThisRound: eligibleThisRound,
      recipients: cumulativeRecipients,
    };
  }

  async markUploadedDocument(documentId: number, username: string) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: { DocAttachments: { where: { deletedAt: null } } },
    });
    if (!doc) throw new NotFoundException(`Document #${documentId} not found`);
    if (doc.createdByUsername !== username) {
      throw new ForbiddenException(
        'Chỉ người tạo văn bản mới được cập nhật trạng thái upload',
      );
    }
    if (doc.workflowId || doc.DocAttachments.length === 0) {
      throw new BadRequestException(
        'Chỉ đánh dấu upload cho văn bản không có luồng ký và đã có file',
      );
    }
    if (!['draft', 'uploaded'].includes(doc.status)) {
      throw new BadRequestException(
        'Chỉ cập nhật trạng thái upload cho văn bản upload hoặc nháp',
      );
    }
    if (doc.status === 'uploaded') return { id: doc.id, status: doc.status };

    const updated = await this.prisma.document.update({
      where: { id: documentId },
      data: { status: 'uploaded' },
    });
    await this.prisma.docHistory.create({
      data: {
        branchId: doc.branchId,
        documentId,
        username,
        action: 'upload',
        description: 'Upload văn bản lên hệ thống',
      },
    });
    return { id: updated.id, status: updated.status };
  }

  async deleteAttachment(
    documentId: number,
    attachmentId: number,
    username: string,
  ) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: { DocAttachments: { where: { deletedAt: null } } },
    });
    if (!doc) throw new NotFoundException(`Document #${documentId} not found`);
    if (doc.createdByUsername !== username) {
      throw new ForbiddenException(
        'Chỉ người tạo văn bản mới được xóa file đính kèm',
      );
    }
    if (!['draft', 'rejected', 'uploaded'].includes(doc.status)) {
      throw new BadRequestException(
        'Chỉ được xóa file ở trạng thái Nháp, Upload hoặc Bị từ chối',
      );
    }
    const attachment = doc.DocAttachments.find(
      (item) => item.id === attachmentId,
    );
    if (!attachment) {
      throw new NotFoundException(`Attachment #${attachmentId} not found`);
    }
    if (doc.status === 'uploaded' && doc.DocAttachments.length <= 1) {
      throw new BadRequestException(
        'Văn bản upload phải còn ít nhất 1 file PDF',
      );
    }

    await this.prisma.docAttachment.update({
      where: { id: attachmentId },
      data: { deletedAt: new Date() },
    });
    return { id: attachmentId, deleted: true };
  }

  /**
   * Gọi lại trích xuất text từ PDF đính kèm → `documents.contentText` (AI tóm tắt, job…).
   */
  async syncPdfTextToDocument(documentId: number): Promise<void> {
    await this.syncContentTextFromPdfAttachments(documentId);
  }

  /**
   * Thu hồi trước đây rollback về bước và giữ status in-progress (signing…).
   * Chuẩn hóa: nếu lịch sử mới nhất là recall mà status chưa đóng → withdrawn.
   */
  private static readonly LEGACY_RECALL_OPEN_STATUSES = [
    'submitted',
    'reviewing',
    'approved',
    'initial_signing',
    'signing',
    'signed',
    'publishing',
    'overdue',
  ] as const;

  private async repairLegacyRecalledDocument(
    documentId: number,
  ): Promise<boolean> {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: { id: true, status: true, deletedAt: true },
    });
    if (!doc || doc.deletedAt) return false;
    if (
      !DocumentsService.LEGACY_RECALL_OPEN_STATUSES.includes(doc.status as any)
    ) {
      return false;
    }

    const lastHistory = await this.prisma.docHistory.findFirst({
      where: { documentId },
      orderBy: { createdAt: 'desc' },
      select: { action: true },
    });
    if (lastHistory?.action !== 'recall') return false;

    await this.prisma.$transaction([
      this.prisma.docApproval.deleteMany({
        where: {
          documentId,
          status: { in: ['waiting', 'processing'] },
        },
      }),
      this.prisma.signingSession.deleteMany({
        where: { documentId },
      }),
      this.prisma.document.update({
        where: { id: documentId },
        data: { status: 'withdrawn' },
      }),
    ]);
    return true;
  }

  private async repairLegacyRecalledDocuments(): Promise<number> {
    const candidates = await this.prisma.document.findMany({
      where: {
        deletedAt: null,
        status: {
          in: [...DocumentsService.LEGACY_RECALL_OPEN_STATUSES],
        },
      },
      select: { id: true },
      take: 500,
    });
    if (!candidates.length) return 0;

    let fixed = 0;
    for (const { id } of candidates) {
      if (await this.repairLegacyRecalledDocument(id)) fixed += 1;
    }
    return fixed;
  }

  /**
   * Văn bản đang kẹt ở bước trùng người trình ký (tạo trước khi có logic bỏ qua) —
   * tự chuyển bước khi mở chi tiết.
   */
  private async repairSubmitterDuplicateWaitingStep(
    documentId: number,
  ): Promise<boolean> {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        Workflow: {
          include: {
            WorkflowSteps: {
              where: { stepOrder: { gt: 0 } },
              orderBy: { stepOrder: 'asc' },
              include: { Assignees: { orderBy: { signOrder: 'asc' } } },
            },
          },
        },
        DocApprovals: { where: { status: 'waiting' } },
      },
    });
    if (!doc?.Workflow?.WorkflowSteps?.length) return false;
    if (
      ![
        'submitted',
        'reviewing',
        'initial_signing',
        'signing',
        'publishing',
      ].includes(doc.status)
    ) {
      return false;
    }

    const steps = doc.Workflow.WorkflowSteps;
    const currentStep = steps.find((s) => s.stepOrder === doc.currentStep);
    if (!currentStep) return false;

    const waiting = doc.DocApprovals.find((a) => a.stepId === currentStep.id);
    if (!waiting) return false;

    const roleCtx = await loadSubmitterStepFilterContext(
      this.prisma,
      doc.createdByUsername,
    );
    const resolved = await this.resolveAssignee(
      currentStep,
      doc.branchId,
      doc.createdByUsername,
      doc.receiverDepartmentId,
      doc.specificAssignees as Record<string, string> | null,
    );

    // Một số luồng dùng step `approve/review` nhưng cấu hình "chỉ ký nháy" (initialSignOnly),
    // hoặc override trên văn bản khiến step này được hiểu như bước ký (`initial_sign`).
    // Không được auto-skip các bước ký/ký nháy, kể cả khi người xử lý trùng người trình.
    const currentSigningKey = resolveSigningStatusKey(
      currentStep.actionType,
      currentStep.conditions,
      getDocumentStepInitialSignOverrides(doc),
      currentStep.id,
    );
    if (currentSigningKey === 'sign' || currentSigningKey === 'initial_sign') {
      return false;
    }

    if (
      !shouldSkipWorkflowStepForSubmitter(
        currentStep,
        doc.createdByUsername,
        resolved,
        doc.specificAssignees as Record<string, string> | null,
        roleCtx,
      )
    ) {
      return false;
    }

    const nextStep = await findNextWorkflowStepForSubmitter(
      steps,
      currentStep.stepOrder,
      {
        createdByUsername: doc.createdByUsername,
        specificAssignees: doc.specificAssignees as Record<
          string,
          string
        > | null,
        roleCtx,
      },
      (step) =>
        this.resolveAssignee(
          step,
          doc.branchId,
          doc.createdByUsername,
          doc.receiverDepartmentId,
          doc.specificAssignees as Record<string, string> | null,
        ),
    );

    const statusMap: Record<string, string> = {
      review: 'reviewing',
      approve: 'reviewing',
      initial_sign: 'initial_signing',
      sign: 'signing',
      publish: 'publishing',
    };
    const nextStatus = nextStep
      ? (statusMap[
          resolveSigningStatusKey(
            nextStep.actionType,
            nextStep.conditions,
            getDocumentStepInitialSignOverrides(doc),
            nextStep.id,
          )
        ] ?? 'reviewing')
      : 'approved';

    const txOps: any[] = [
      this.prisma.docApproval.update({
        where: { id: waiting.id },
        data: {
          action: 'approved',
          status: 'done',
          actedAt: new Date(),
          comment: 'Tự động bỏ qua — trùng người trình ký',
        },
      }),
      this.prisma.document.update({
        where: { id: documentId },
        data: {
          status: nextStatus,
          currentStep: nextStep?.stepOrder ?? doc.currentStep,
          ...(nextStep ? {} : { completedAt: new Date() }),
        },
      }),
      this.prisma.docHistory.create({
        data: {
          branchId: doc.branchId,
          documentId,
          username: doc.createdByUsername,
          action: 'auto_skip',
          description: nextStep
            ? `Bỏ qua bước "${currentStep.stepName}" (người trình ký), chuyển sang "${nextStep.stepName}"`
            : `Bỏ qua bước "${currentStep.stepName}" (người trình ký)`,
        },
      }),
    ];

    let stepArrivalAssigneeId: string | null = null;
    if (nextStep) {
      const subAssignees = nextStep.Assignees ?? [];
      let assigneeId: string | null = null;
      let deadlineHours: number | null | undefined;

      if (subAssignees.length > 0) {
        const firstSub = subAssignees[0];
        assigneeId = await this.resolveAssignee(
          { ...firstSub, id: nextStep.id, actionType: nextStep.actionType },
          doc.branchId,
          doc.createdByUsername,
          doc.receiverDepartmentId,
          doc.specificAssignees as Record<string, string> | null,
        );
        deadlineHours = firstSub.deadlineHours;
      } else {
        assigneeId = await this.resolveAssignee(
          nextStep,
          doc.branchId,
          doc.createdByUsername,
          doc.receiverDepartmentId,
          doc.specificAssignees as Record<string, string> | null,
        );
        deadlineHours = nextStep.deadlineHours;
      }

      if (!assigneeId) return false;

      const deadline = deadlineHours
        ? new Date(Date.now() + deadlineHours * 60 * 60 * 1000)
        : null;

      txOps.push(
        this.prisma.docApproval.create({
          data: {
            branchId: doc.branchId,
            documentId,
            stepId: nextStep.id,
            approverUsername: assigneeId,
            action: 'pending',
            status: 'waiting',
            deadline,
          },
        }),
        this.prisma.notification.create({
          data: {
            branchId: doc.branchId,
            username: assigneeId,
            title: `Văn bản cần ${nextStep.stepName}`,
            message: `Văn bản "${doc.title}" đang chờ bạn ${(nextStep.stepName ?? nextStep.actionType).toLowerCase()}`,
            type: 'approval',
            mobileType: mobileTypeForStep(nextStep.actionType),
            referenceType: 'document',
            referenceId: documentId,
          },
        }),
      );
      stepArrivalAssigneeId = assigneeId;
    }

    await this.prisma.$transaction(txOps);
    if (!nextStep) {
      void this.approvalsService.completeWithAutoPublish(
        documentId,
        doc.createdByUsername,
        doc.branchId,
      );
    }
    if (stepArrivalAssigneeId && nextStep) {
      void this.approvalsService.notifyAssigneeStepArrival(
        stepArrivalAssigneeId,
        {
          id: documentId,
          documentNumber: doc.documentNumber,
          title: doc.title,
          branchId: doc.branchId,
        },
        nextStep,
      );
    }
    return true;
  }
}
