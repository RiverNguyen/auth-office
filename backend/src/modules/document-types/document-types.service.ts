import { containsIns } from '../../utils/prisma-db.util';
import {
  BadRequestException,
  ForbiddenException,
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
import { BravoEmployeeService } from '../sync/bravo-employee.service';

import type { JwtUser } from '../../core/decorators/current-user.decorator';

const OFFICE_TEMPLATE_DIR = join(process.cwd(), 'uploads', 'office-templates');

@Injectable()
export class DocumentTypesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly bravoEmployees: BravoEmployeeService,
  ) {}

  private async getUserScope(user?: JwtUser) {
    if (!user?.sub) return { branchId: null };
    return { branchId: user.branchId ?? null };
  }

  private assertDocumentTypeOwner(
    item: { createdByUsername: string | null },
    currentUser: JwtUser,
  ) {
    if (item.createdByUsername !== currentUser.sub) {
      throw new ForbiddenException(
        'Chỉ người tạo loại văn bản mới được phép chỉnh sửa hoặc xóa',
      );
    }
  }

  private async buildVisibilityWhere(user?: JwtUser) {
    const scope = await this.getUserScope(user);
    const branchWhere =
      scope.branchId != null
        ? { OR: [{ branchId: scope.branchId }, { branchId: null }] }
        : {};
    return { AND: [branchWhere] };
  }

  private normalizeDepartmentIds(item: {
    departmentId?: number | null;
    departmentIds?: number[] | null;
  }) {
    const ids = Array.isArray(item.departmentIds) ? item.departmentIds : [];
    if (ids.length > 0) return [...new Set(ids.map((v) => Number(v)).filter(Number.isFinite))];
    if (item.departmentId != null) return [Number(item.departmentId)];
    return [];
  }

  private async buildDepartmentLabels(items: Array<{
    departmentId?: number | null;
    departmentIds?: number[] | null;
  }>) {
    const allIds = [
      ...new Set(
        items.flatMap((item) => this.normalizeDepartmentIds(item)).filter(Boolean),
      ),
    ];
    if (allIds.length === 0) return new Map<number, string>();
    const rows = await this.prisma.department.findMany({
      where: { id: { in: allIds } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((row) => [row.id, row.name]));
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
          Department: { select: { id: true, name: true } },
        },
      }),
      this.prisma.documentType.count({ where }),
    ]);

    const deptLabelMap = await this.buildDepartmentLabels(items);
    const creatorNames = await this.bravoEmployees.findFullNamesByUsernames(
      items
        .map((item) => item.createdByUsername?.trim())
        .filter((value): value is string => !!value),
    );

    const data = items.map((item) => ({
      ...item,
      docCount: item._count.Documents,
      creatorName:
        creatorNames.get(String(item.createdByUsername ?? '').toLowerCase()) ??
        item.createdByUsername ??
        null,
      departmentIds: this.normalizeDepartmentIds(item),
      departmentNames: this
        .normalizeDepartmentIds(item)
        .map((id) => deptLabelMap.get(id))
        .filter(Boolean),
      departmentName: item.Department?.name ?? null,
      departmentScopeLabel:
        this.normalizeDepartmentIds(item).length === 0
          ? 'Tất cả phòng ban'
          : this
              .normalizeDepartmentIds(item)
              .map((id) => deptLabelMap.get(id))
              .filter(Boolean)
              .join(', '),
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
            Department: { select: { id: true, name: true } },
          },
        })
      : await this.prisma.documentType.findUnique({
          where: { id },
          include: {
            Department: { select: { id: true, name: true } },
          },
        });
    if (!item) throw new NotFoundException(`DocumentType #${id} not found`);
    const deptLabelMap = await this.buildDepartmentLabels([item]);
    const departmentIds = this.normalizeDepartmentIds(item);
    const creatorNames = await this.bravoEmployees.findFullNamesByUsernames(
      item.createdByUsername ? [item.createdByUsername] : [],
    );
    return {
      ...item,
      creatorName:
        creatorNames.get(String(item.createdByUsername ?? '').toLowerCase()) ??
        item.createdByUsername ??
        null,
      departmentName: item.Department?.name ?? null,
      departmentIds,
      departmentNames: departmentIds
        .map((deptId) => deptLabelMap.get(deptId))
        .filter(Boolean),
      departmentScopeLabel:
        departmentIds.length === 0
          ? 'Tất cả phòng ban'
          : departmentIds
              .map((deptId) => deptLabelMap.get(deptId))
              .filter(Boolean)
              .join(', '),
    };
  }

  async create(dto: CreateDocumentTypeDto, user: JwtUser) {
    const scope = await this.getUserScope(user);
    const departmentIds = Array.isArray(dto.departmentIds)
      ? [...new Set(dto.departmentIds.map(Number).filter(Number.isFinite))]
      : [];
    return this.prisma.documentType.create({
      data: {
        ...dto,
        departmentIds,
        departmentId: null,
        branchId: scope.branchId,
        createdByUsername: user.sub,
      },
      include: {
        Department: { select: { id: true, name: true } },
      },
    });
  }

  async update(id: number, dto: UpdateDocumentTypeDto, user: JwtUser) {
    const existing = await this.prisma.documentType.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`DocumentType #${id} not found`);
    this.assertDocumentTypeOwner(existing, user);
    try {
      const departmentIds =
        dto.departmentIds === undefined
          ? undefined
          : [...new Set((dto.departmentIds ?? []).map(Number).filter(Number.isFinite))];
      return await this.prisma.documentType.update({
        where: { id },
        data: {
          ...dto,
          ...(departmentIds
            ? {
                departmentIds,
                departmentId: null,
              }
            : {}),
        },
      });
    } catch (error) {
      console.error(`[DocumentType] update #${id} failed:`, error);
      throw error;
    }
  }

  async remove(id: number, user: JwtUser) {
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
    this.assertDocumentTypeOwner(item, user);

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
    if (user) {
      this.assertDocumentTypeOwner(docType, user);
    }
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

  async forceSaveOfficeTemplate(id: number, user?: JwtUser) {
    if (user) {
      const docType = await this.findOne(id, user);
      this.assertDocumentTypeOwner(docType, user);
    }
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
