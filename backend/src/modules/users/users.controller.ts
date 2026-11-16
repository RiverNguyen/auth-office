import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { randomBytes } from 'crypto';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserQueryDto } from './dto/user-query.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';

const SIGNATURE_UPLOAD_DIR = join(process.cwd(), 'uploads', 'signatures');
const MISA_SIGNATURE_UPLOAD_DIR = join(
  process.cwd(),
  'uploads',
  'misa-signatures',
);

async function normalizeSignatureToTransparentPng(
  absInputPath: string,
): Promise<{
  buffer: Buffer;
}> {
  // Mục tiêu:
  // - Chuyển ảnh jpg/webp/png -> png
  // - Tách nền sáng (thường là trắng) -> nền trong suốt (giữ lại nét chữ ký)
  //
  // Dùng ngưỡng động theo độ sáng viền (sample cạnh ảnh).
  // Trước đây ngưỡng cố định làm nền vẫn còn (alpha vẫn > 0).

  const sharp = require('sharp');

  const { data, info } = await sharp(absInputPath)
    .ensureAlpha()
    .raw()
    .toBuffer({
      resolveWithObject: true,
    });

  const lum = (r: number, g: number, b: number) =>
    0.2126 * r + 0.7152 * g + 0.0722 * b;

  // Sample độ sáng ở viền để ước lượng màu nền.
  const w = info.width;
  const h = info.height;
  const step = Math.max(2, Math.floor(Math.min(w, h) / 80)); // giảm độ nặng CPU
  const lums: number[] = [];

  const pushSample = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    if (a < 20) return;
    const L = lum(r, g, b);
    // Chỉ lấy pixel sáng (nền). Tránh lấy pixel tối của chữ ký.
    if (L > 180) lums.push(L);
  };

  for (let x = 0; x < w; x += step) {
    pushSample(x, 0);
    pushSample(x, h - 1);
  }
  for (let y = 0; y < h; y += step) {
    pushSample(0, y);
    pushSample(w - 1, y);
  }

  lums.sort((a, b) => a - b);
  const bgLum = lums.length ? lums[Math.floor(lums.length * 0.5)] : 245;

  // Hard/Soft threshold để tạo gradient alpha ở rìa nét ký (giảm răng cưa).
  const hard = Math.max(0, bgLum - 5);
  const soft = Math.max(0, bgLum - 25);

  // data là Buffer RGBA theo thứ tự [r,g,b,a, r,g,b,a, ...]
  for (let p = 0; p < info.width * info.height; p++) {
    const i = p * 4;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];

    // Nếu input đã có alpha thấp -> coi là trong suốt
    if (a < 20) {
      data[i + 3] = 0;
      continue;
    }

    const L = lum(r, g, b);

    if (L >= hard) {
      data[i + 3] = 0;
      continue;
    }
    if (L <= soft) {
      // Vùng chữ ký (tối hơn nhiều) -> giữ alpha gốc
      data[i + 3] = a;
      continue;
    }

    // Gradient chuyển tiếp: tại L=soft -> alpha=a, tại L=hard -> alpha=0
    const t = (hard - L) / (hard - soft); // t in (0..1)
    data[i + 3] = Math.round(t * a);
  }

  const out = await sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png()
    .toBuffer();

  return { buffer: out };
}

/** Trường đủ cho chọn người (ký hộ, phân công) — không lộ email/SĐT/quyền khi thiếu USER_VIEW. */
const PICKER_FIELDS = [
  'id', 'username', 'fullName', 'displayName', 'avatarUrl', 'status',
  'Role', 'Department', 'Position', 'departmentId', 'positionId',
  'departmentName', 'positionName',
] as const;

function canViewUserDetails(user: JwtUser): boolean {
  return (
    user.roleCode === 'ROLE_ADMIN' ||
    (Array.isArray(user.permissions) && user.permissions.includes('USER_VIEW'))
  );
}

function toPickerUser(row: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const key of PICKER_FIELDS) if (key in row) out[key] = row[key];
  const role = row.Role as { id?: number; name?: string; code?: string } | null;
  if (role) out.Role = { id: role.id, name: role.name, code: role.code };
  return out;
}

@ApiTags('Người dùng')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('users')
export class UsersController {
  constructor(private usersService: UsersService) {}

  // ─── Signature Image (Personal) ───

  @Post('me/signature')
  @ApiOperation({ summary: 'Tải ảnh chữ ký cá nhân (PNG trong suốt)' })
  @ApiConsumes('multipart/form-data')
  @ApiQuery({
    name: 'type',
    required: false,
    type: String,
    description: 'initial để lưu chữ ký nháy; bỏ trống thì lưu chữ ký chính',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req: any, _file: any, cb: any) => {
          if (!existsSync(SIGNATURE_UPLOAD_DIR)) {
            mkdirSync(SIGNATURE_UPLOAD_DIR, { recursive: true });
          }
          cb(null, SIGNATURE_UPLOAD_DIR);
        },
        filename: (_req: any, file: any, cb: any) => {
          const unique = randomBytes(8).toString('hex');
          const ext = extname(String(file.originalname)).toLowerCase();
          cb(null, `sig_${unique}${ext}`);
        },
      }),
      limits: { fileSize: 1024 * 1024 * 1024 }, // 1GB
      fileFilter: (_req: any, file: any, cb: any) => {
        const ext = extname(String(file.originalname)).toLowerCase();
        const imageTypes = ['.png', '.jpg', '.jpeg', '.webp'];
        if (!imageTypes.includes(ext)) {
          return cb(
            new BadRequestException(
              'Chỉ chấp nhận file ảnh PNG/JPG/WebP (sẽ tự tách nền khi lưu)',
            ),
            false,
          );
        }
        const { PrismaClient } = require('@prisma/client');
        const prisma = new PrismaClient();
        prisma.systemSetting
          .findFirst({
            where: { branchId: null, group: 'general', key: 'allowedExts' },
          })
          .then((setting: any) => {
            const allowedExts = setting?.value
              ? setting.value
                  .split(',')
                  .map((s: string) => s.trim().toLowerCase())
              : ['.png', '.jpg', '.jpeg', '.webp'];
            if (allowedExts.includes(ext)) {
              cb(null, true);
            } else {
              cb(
                new BadRequestException(
                  `Định dạng file ảnh ${ext} không được phép tải lên theo cấu hình hệ thống`,
                ),
                false,
              );
            }
          })
          .catch(() => {
            cb(null, true);
          })
          .finally(() => {
            prisma.$disconnect().catch(() => {});
          });
      },
    }),
  )
  async uploadSignature(
    @UploadedFile() file: any,
    @CurrentUser() user: JwtUser,
    @Query('type') type?: string,
  ) {
    if (!file) throw new BadRequestException('Vui lòng chọn file ảnh chữ ký');

    const absInputPath = join(
      process.cwd(),
      'uploads',
      'signatures',
      file.filename,
    );
    if (!existsSync(absInputPath)) {
      throw new BadRequestException(
        'Không tìm thấy file ảnh chữ ký sau khi upload',
      );
    }

    // Luôn lưu chữ ký ở dạng PNG trong suốt đã tách nền
    const outFilename = file.filename.replace(/\.(png|jpe?g|webp)$/i, '.png');
    const absOutPath = join(
      process.cwd(),
      'uploads',
      'signatures',
      outFilename,
    );

    let buffer: Buffer;
    try {
      ({ buffer } = await normalizeSignatureToTransparentPng(absInputPath));
    } catch (e) {
      throw new BadRequestException(
        'Không thể xử lý ảnh chữ ký (tách nền thất bại). Vui lòng thử lại với ảnh rõ nét, nền trắng, định dạng JPG/PNG/WEBP.',
      );
    }
    writeFileSync(absOutPath, buffer);

    const filePath = `/uploads/signatures/${outFilename}`;
    const signatureType = type === 'initial' ? 'initial' : 'main';
    return this.usersService.uploadSignature(user.sub, filePath, signatureType);
  }

  @Get('me/signature')
  @ApiOperation({ summary: 'Lấy ảnh chữ ký cá nhân hiện tại' })
  getMySignature(@CurrentUser() user: JwtUser) {
    return this.usersService.getMySignature(user.sub);
  }

  // ─── Digital Signature Configuration ───

  @Post('me/digital-signature-config')
  @ApiOperation({ summary: 'Cập nhật cấu hình chữ ký số (MISA, VNPT,...)' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['provider', 'username'],
      properties: {
        provider: { type: 'string' },
        username: { type: 'string' },
        password: { type: 'string' },
      },
    },
  })
  updateSignatureConfig(
    @CurrentUser() user: JwtUser,
    @Body('provider') provider: string,
    @Body('username') username: string,
    @Body('password') password?: string,
  ) {
    if (!provider || !username) {
      throw new BadRequestException(
        'Vui lòng cung cấp nhà cung cấp (provider) và tài khoản (username)',
      );
    }
    return this.usersService.updateSignatureConfig(
      user.sub,
      provider,
      username,
      password,
    );
  }

  @Get('me/digital-signature-config')
  @ApiOperation({ summary: 'Lấy cấu hình chữ ký số cá nhân hiện tại' })
  getSignatureConfig(@CurrentUser() user: JwtUser) {
    // Không trả về password khi lấy qua API public cho frontend
    return this.usersService.getSignatureConfig(user.sub, false);
  }

  @Delete('me/digital-signature-config')
  @ApiOperation({ summary: 'Xoá cấu hình chữ ký số cá nhân' })
  deleteSignatureConfig(@CurrentUser() user: JwtUser) {
    return this.usersService.deleteSignatureConfig(user.sub);
  }

  @Get('me/misa-signature-images')
  @ApiOperation({
    summary: 'Danh sách ảnh chữ ký mẫu MISA eSign (đã đồng bộ vào hệ thống)',
  })
  @ApiQuery({ name: 'certAlias', required: false, type: String })
  listMisaSignatureImages(
    @CurrentUser() user: JwtUser,
    @Query('certAlias') certAlias?: string,
  ) {
    return this.usersService.listMisaSignatureImages(user.sub, certAlias);
  }

  @Post('me/misa-signature-images')
  @ApiOperation({
    summary: 'Thêm ảnh chữ ký mẫu MISA (giống ảnh trong app MISA eSign)',
  })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req: any, _file: any, cb: any) => {
          if (!existsSync(MISA_SIGNATURE_UPLOAD_DIR)) {
            mkdirSync(MISA_SIGNATURE_UPLOAD_DIR, { recursive: true });
          }
          cb(null, MISA_SIGNATURE_UPLOAD_DIR);
        },
        filename: (_req: any, file: any, cb: any) => {
          const unique = randomBytes(8).toString('hex');
          const ext = extname(String(file.originalname)).toLowerCase();
          cb(null, `misa_sig_${unique}${ext}`);
        },
      }),
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_req: any, file: any, cb: any) => {
        const ext = extname(String(file.originalname)).toLowerCase();
        const imageTypes = ['.png', '.jpg', '.jpeg', '.webp'];
        if (!imageTypes.includes(ext)) {
          return cb(
            new BadRequestException('Chỉ chấp nhận file ảnh PNG/JPG/WebP'),
            false,
          );
        }
        const { PrismaClient } = require('@prisma/client');
        const prisma = new PrismaClient();
        prisma.systemSetting
          .findFirst({
            where: { branchId: null, group: 'general', key: 'allowedExts' },
          })
          .then((setting: any) => {
            const allowedExts = setting?.value
              ? setting.value
                  .split(',')
                  .map((s: string) => s.trim().toLowerCase())
              : ['.png', '.jpg', '.jpeg', '.webp'];
            if (allowedExts.includes(ext)) {
              cb(null, true);
            } else {
              cb(
                new BadRequestException(
                  `Định dạng file ảnh ${ext} không được phép tải lên theo cấu hình hệ thống`,
                ),
                false,
              );
            }
          })
          .catch(() => {
            cb(null, true);
          })
          .finally(() => {
            prisma.$disconnect().catch(() => {});
          });
      },
    }),
  )
  async uploadMisaSignatureImage(
    @UploadedFile() file: any,
    @CurrentUser() user: JwtUser,
    @Body('name') name?: string,
    @Body('certAlias') certAlias?: string,
  ) {
    if (!file)
      throw new BadRequestException('Vui lòng chọn file ảnh chữ ký MISA');

    const absInputPath = join(MISA_SIGNATURE_UPLOAD_DIR, file.filename);
    if (!existsSync(absInputPath)) {
      throw new BadRequestException('Không tìm thấy file sau khi upload');
    }

    const outFilename = file.filename.replace(/\.(png|jpe?g|webp)$/i, '.png');
    const absOutPath = join(MISA_SIGNATURE_UPLOAD_DIR, outFilename);

    let buffer: Buffer;
    try {
      ({ buffer } = await normalizeSignatureToTransparentPng(absInputPath));
    } catch {
      throw new BadRequestException(
        'Không thể xử lý ảnh chữ ký. Vui lòng dùng ảnh rõ nét, nền trắng, định dạng PNG/JPG.',
      );
    }
    writeFileSync(absOutPath, buffer);

    const filePath = `/uploads/misa-signatures/${outFilename}`;
    return this.usersService.addMisaSignatureImage(
      user.sub,
      filePath,
      name,
      certAlias,
    );
  }

  @Delete('me/misa-signature-images/:id')
  @ApiOperation({ summary: 'Xóa ảnh chữ ký mẫu MISA' })
  deleteMisaSignatureImage(
    @CurrentUser() user: JwtUser,
    @Param('id') id: string,
  ) {
    return this.usersService.deleteMisaSignatureImage(user.sub, id);
  }

  // ─── Excel Operations ───

  @Get('export')
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({ summary: 'Xuất danh sách người dùng ra file Excel' })
  async exportExcel(@CurrentUser() user: JwtUser, @Res() res: any) {
    const buffer = await this.usersService.exportToExcel(user);
    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename=Danh_sach_nguoi_dung_${Date.now()}.xlsx`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  @Post('import')
  @Roles('ROLE_ADMIN')
  @ApiOperation({ summary: 'Nhập người dùng hàng loạt từ Excel' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(FileInterceptor('file'))
  async importExcel(@UploadedFile() file: any, @CurrentUser() user: JwtUser) {
    if (!file) throw new BadRequestException('Vui lòng chọn file Excel');
    return this.usersService.importFromExcel(file.buffer, user);
  }

  @Post('sync-bravo-accounts')
  @Roles('ROLE_ADMIN')
  @ApiOperation({ summary: 'Đồng bộ tài khoản người dùng từ Bravo' })
  syncBravoAccounts(@CurrentUser() user: JwtUser) {
    return this.usersService.syncBravoUserAccounts(user);
  }

  // ─── CRUD Endpoints ───

  @Get()
  @ApiOperation({ summary: 'Danh sách người dùng — phân trang, tìm kiếm' })
  async findAll(@Query() query: UserQueryDto, @CurrentUser() user: JwtUser) {
    const result = await this.usersService.findAll(query, user);
    if (canViewUserDetails(user) || !Array.isArray(result?.data)) return result;
    return {
      ...result,
      data: (result.data as Record<string, unknown>[]).map(toPickerUser),
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết người dùng' })
  async findOne(@Param('id') id: string, @CurrentUser() user: JwtUser) {
    const result = await this.usersService.findOne(id);
    if (canViewUserDetails(user) || id === user.sub) return result;
    return {
      ...result,
      data: toPickerUser(result.data as Record<string, unknown>),
    };
  }

  @Post()
  @RequirePermissions('USER_CREATE')
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({ summary: 'Tạo người dùng mới' })
  create(@Body() dto: CreateUserDto, @CurrentUser() user: JwtUser) {
    return this.usersService.create(dto, user);
  }

  @Put(':id')
  @RequirePermissions('USER_UPDATE')
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({ summary: 'Cập nhật thông tin người dùng' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.usersService.update(id, dto, user);
  }

  @Put(':id/lock')
  @RequirePermissions('USER_UPDATE')
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({ summary: 'Khóa tài khoản' })
  lock(@Param('id') id: string, @CurrentUser() user: JwtUser) {
    return this.usersService.toggleLock(id, true, user);
  }

  @Put(':id/unlock')
  @RequirePermissions('USER_UPDATE')
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({ summary: 'Mở khóa tài khoản' })
  unlock(@Param('id') id: string, @CurrentUser() user: JwtUser) {
    return this.usersService.toggleLock(id, false, user);
  }

  @Put(':id/reset-password')
  @RequirePermissions('USER_UPDATE')
  @Roles('ROLE_ADMIN')
  @ApiOperation({ summary: 'Admin đặt lại mật khẩu cho người dùng' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['newPassword'],
      properties: { newPassword: { type: 'string', minLength: 6 } },
    },
  })
  resetPassword(
    @Param('id') id: string,
    @Body('newPassword') newPassword: string,
  ) {
    return this.usersService.resetPassword(id, newPassword);
  }

  @Delete(':id')
  @RequirePermissions('USER_DELETE')
  @Roles('ROLE_ADMIN')
  @ApiOperation({ summary: 'Xóa người dùng (soft delete)' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtUser) {
    return this.usersService.remove(id, user);
  }
}
