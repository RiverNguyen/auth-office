import { containsIns } from '../../utils/prisma-db.util';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync, mkdirSync } from 'fs';
import { stat, writeFile } from 'fs/promises';
import { join } from 'path';
import JSZip from 'jszip';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateDocumentTypeDto } from './dto/create-document-type.dto';
import { UpdateDocumentTypeDto } from './dto/update-document-type.dto';
import { QueryDocumentTypeDto } from './dto/query-document-type.dto';
import {
  onlyOfficeAuthHeaders,
  withOnlyOfficeToken,
} from '../../utils/onlyoffice-jwt.util';

import type { JwtUser } from '../../core/decorators/current-user.decorator';

const OFFICE_TEMPLATE_DIR = join(process.cwd(), 'uploads', 'office-templates');

@Injectable()
export class DocumentTypesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private async getUserScope(user?: JwtUser) {
    if (!user?.sub) return { branchId: null, departmentId: null };
    const current = await this.prisma.user.findUnique({
      where: { id: user.sub },
      select: {
        branchId: true,
        departmentId: true,
        bravoDepartmentNames: true,
      },
    });
    const branchId = current?.branchId ?? user.branchId ?? null;
    return {
      branchId,
      departmentId:
        current?.departmentId ??
        (await this.resolveDepartmentIdFromBravoNames(
          branchId,
          current?.bravoDepartmentNames,
        )),
    };
  }

  private normalizeDepartmentText(value: unknown) {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/\b(phong|ban|bo phan|don vi)\b/g, ' ')
      .replace(/cong nghe thong tin/g, 'cong nghe tt')
      .replace(/thong tin/g, 'tt')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .replace(/\s+/g, ' ');
  }

  private async resolveDepartmentIdFromBravoNames(
    branchId: number | null,
    bravoDepartmentNames: unknown,
  ) {
    const names = Array.isArray(bravoDepartmentNames)
      ? bravoDepartmentNames.map((name) => String(name ?? '').trim()).filter(Boolean)
      : [];
    if (names.length === 0) return null;

    const departments = await this.prisma.department.findMany({
      where: {
        status: 'active',
        ...(branchId != null ? { branchId } : {}),
      },
      select: { id: true, name: true, code: true },
    });

    for (const rawName of names) {
      const target = this.normalizeDepartmentText(rawName);
      const found = departments.find((department) => {
        const depName = this.normalizeDepartmentText(department.name);
        const depCode = this.normalizeDepartmentText(department.code);
        return (
          depName === target ||
          depName.includes(target) ||
          target.includes(depName) ||
          (!!depCode && target.includes(depCode.replace(/^dept /, '')))
        );
      });
      if (found) return found.id;
    }

    return null;
  }

  private async buildVisibilityWhere(user?: JwtUser) {
    const scope = await this.getUserScope(user);
    const branchWhere =
      scope.branchId != null
        ? { OR: [{ branchId: scope.branchId }, { branchId: null }] }
        : {};
    const departmentWhere =
      scope.departmentId != null
        ? { OR: [{ departmentId: scope.departmentId }, { departmentId: null }] }
        : { departmentId: null };
    return { AND: [branchWhere, departmentWhere] };
  }

  async findAll(query: QueryDocumentTypeDto, user?: JwtUser) {
    const { page = 1, limit = 10, keyword } = query;
    const skip = (page - 1) * limit;

    const where: any = await this.buildVisibilityWhere(user);
    if (keyword) {
      where.AND.push({
        OR: [
          { name: containsIns(keyword) },
          { code: containsIns(keyword) },
        ],
      });
    }

    const [items, total] = await Promise.all([
      this.prisma.documentType.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: { Documents: true },
          },
          Creator: { select: { id: true, fullName: true, username: true } },
          Department: { select: { id: true, name: true } },
        },
      }),
      this.prisma.documentType.count({ where }),
    ]);

    const data = items.map((item) => ({
      ...item,
      docCount: item._count.Documents,
      creatorName: item.Creator?.fullName ?? item.Creator?.username ?? null,
      departmentName: item.Department?.name ?? null,
    }));

    return {
      data,
      metadata: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: number, user?: JwtUser) {
    const item = user
      ? await this.prisma.documentType.findFirst({
          where: { id, ...(await this.buildVisibilityWhere(user)) },
          include: {
            Creator: { select: { id: true, fullName: true, username: true } },
            Department: { select: { id: true, name: true } },
          },
        })
      : await this.prisma.documentType.findUnique({
          where: { id },
          include: {
            Creator: { select: { id: true, fullName: true, username: true } },
            Department: { select: { id: true, name: true } },
          },
        });
    if (!item) throw new NotFoundException(`DocumentType #${id} not found`);
    return {
      ...item,
      creatorName: item.Creator?.fullName ?? item.Creator?.username ?? null,
      departmentName: item.Department?.name ?? null,
    };
  }

  async create(dto: CreateDocumentTypeDto, user: JwtUser) {
    const scope = await this.getUserScope(user);
    return this.prisma.documentType.create({
      data: {
        ...dto,
        branchId: scope.branchId,
        departmentId: scope.departmentId,
        createdBy: user.sub,
      },
      include: {
        Creator: { select: { id: true, fullName: true, username: true } },
        Department: { select: { id: true, name: true } },
      },
    });
  }

  async update(id: number, dto: UpdateDocumentTypeDto) {
    const existing = await this.prisma.documentType.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`DocumentType #${id} not found`);
    try {
      return await this.prisma.documentType.update({
        where: { id },
        data: dto,
      });
    } catch (error) {
      console.error(`[DocumentType] update #${id} failed:`, error);
      throw error;
    }
  }

  async remove(id: number) {
    const item = await this.prisma.documentType.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            Documents: true,
          },
        },
      },
    });

    if (!item) throw new NotFoundException(`DocumentType #${id} not found`);

    if (item.status !== 'inactive') {
      throw new BadRequestException(
        'Không thể xóa loại văn bản đang hoạt động. Vui lòng chuyển trạng thái sang "Ngừng hoạt động" trước khi thực hiện xóa.',
      );
    }

    if (item._count.Documents > 0) {
      throw new BadRequestException(
        'Loại văn bản này đã được sử dụng trong hệ thống. Để đảm bảo tính toàn vẹn dữ liệu, bạn không thể xóa loại văn bản đã có dữ liệu liên kết.',
      );
    }

    return this.prisma.documentType.delete({ where: { id } });
  }

  private officeTemplatePath(id: number) {
    return join(OFFICE_TEMPLATE_DIR, `document-type-${id}.docx`);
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

  private publicBaseUrl() {
    return (
      this.config.get<string>('PUBLIC_BASE_URL') ||
      this.config.get<string>('BACKEND_PUBLIC_URL') ||
      'http://host.docker.internal:4000'
    ).replace(/\/+$/, '');
  }

  private documentServerUrl() {
    return (
      this.config.get<string>('ONLYOFFICE_DOCUMENT_SERVER_URL') ||
      'http://localhost:8080'
    ).replace(/\/+$/, '');
  }

  private commandServiceUrl() {
    return (
      this.config.get<string>('ONLYOFFICE_INTERNAL_URL') ||
      this.config.get<string>('ONLYOFFICE_DOCUMENT_SERVER_URL') ||
      'http://localhost:8080'
    ).replace(/\/+$/, '');
  }

  async getOfficeTemplateConfig(id: number, uploadedName?: string, user?: JwtUser) {
    const docType = await this.findOne(id, user);
    const path = this.officeTemplatePath(id);
    if (!existsSync(path)) {
      if (!existsSync(OFFICE_TEMPLATE_DIR)) mkdirSync(OFFICE_TEMPLATE_DIR, { recursive: true });
      await this.writeBlankDocx(path);
    }

    const fileStat = await stat(path);
    const baseUrl = this.publicBaseUrl();
    const documentServerUrl = this.documentServerUrl();
    const title = uploadedName || `${docType.code || 'template'}-${docType.name}.docx`;

    const config = withOnlyOfficeToken({
      type: 'desktop',
      documentType: 'word',
      width: '100%',
      height: '100%',
      document: {
        fileType: 'docx',
        key: `document-type-${id}-${fileStat.mtimeMs}`.replace(/[^0-9a-zA-Z-]/g, '-'),
        title,
        url: `${baseUrl}/uploads/office-templates/document-type-${id}.docx`,
      },
      editorConfig: {
        mode: 'edit',
        lang: 'vi',
        callbackUrl: `${baseUrl}/api/v1/document-types/${id}/office-template/callback`,
        user: {
          id: String(user?.sub ?? 'admin'),
          name: user?.username ?? 'E-Office',
        },
        customization: {
          autosave: true,
          compactToolbar: false,
          forcesave: true,
        },
      },
    });

    return {
      documentServerUrl,
      config,
    };
  }

  async handleOfficeTemplateCallback(id: number, body: any) {
    if (![2, 6].includes(Number(body?.status))) {
      return { error: 0 };
    }

    if (!body?.url) {
      return { error: 1 };
    }

    if (!existsSync(OFFICE_TEMPLATE_DIR)) mkdirSync(OFFICE_TEMPLATE_DIR, { recursive: true });
    const response = await fetch(body.url);
    if (!response.ok) {
      return { error: 1 };
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    await writeFile(this.officeTemplatePath(id), buffer);
    return { error: 0 };
  }

  async forceSaveOfficeTemplate(id: number) {
    const path = this.officeTemplatePath(id);
    if (!existsSync(path)) {
      throw new NotFoundException('Chưa có file DOCX cho biểu mẫu này');
    }

    const fileStat = await stat(path);
    const key = `document-type-${id}-${fileStat.mtimeMs}`.replace(/[^0-9a-zA-Z-]/g, '-');
    const payload = withOnlyOfficeToken({ c: 'forcesave', key });
    const response = await fetch(`${this.commandServiceUrl()}/coauthoring/CommandService.ashx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...onlyOfficeAuthHeaders(payload) },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return { success: false, error: response.status, message: 'Không gửi được yêu cầu lưu tới ONLYOFFICE' };
    }

    const result = await response.json().catch(() => ({}));
    if (Number(result?.error ?? 0) !== 0) {
      return { success: false, error: result.error, message: 'ONLYOFFICE chưa lưu được file hiện tại' };
    }

    return { success: true };
  }
}
