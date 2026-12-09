/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return */
import {
  Controller,
  Post,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiConsumes,
} from '@nestjs/swagger';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import { randomBytes } from 'crypto';
import { decodeUploadedFileName } from '../../utils/upload-filename.util';
import {
  assertSafeDiskUpload,
  assertSafeUploadFilename,
} from '../fs/upload-safety.util';
import { VirusScanService } from '../fs/virus-scan.service';

const UPLOAD_DIR = join(process.cwd(), 'uploads');

@ApiTags('Tải lên')
@ApiBearerAuth()
@Controller('upload')
export class UploadController {
  constructor(private readonly virusScan: VirusScanService) {}

  @Post('image')
  @ApiOperation({ summary: 'Upload ảnh (logo, avatar...)' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req: any, _file: any, cb: any) => {
          if (!existsSync(UPLOAD_DIR)) {
            mkdirSync(UPLOAD_DIR, { recursive: true });
          }
          cb(null, UPLOAD_DIR);
        },
        filename: (_req: any, file: any, cb: any) => {
          const unique = randomBytes(8).toString('hex');
          const ext = extname(String(file.originalname)).toLowerCase();
          cb(null, `${unique}${ext}`);
        },
      }),
      limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
      fileFilter: (_req: any, file: any, cb: any) => {
        const originalName = decodeUploadedFileName(String(file.originalname));
        try {
          assertSafeUploadFilename(originalName);
        } catch (error) {
          return cb(error, false);
        }
        const ext = extname(originalName).toLowerCase();
        const imageTypes = ['.jpg', '.jpeg', '.png', '.gif', '.svg', '.webp'];
        if (!imageTypes.includes(ext)) {
          return cb(
            new BadRequestException(
              'Chỉ chấp nhận file ảnh (jpg, png, gif, svg, webp)',
            ),
            false,
          );
        }
        const { PrismaClient } = require('@prisma/client');
        const prisma = new PrismaClient();
        prisma.systemSetting.findFirst({
          where: { branchId: null, group: 'general', key: 'allowedExts' },
        })
          .then((setting: any) => {
            const allowedExts = setting?.value
              ? setting.value.split(',').map((s: string) => s.trim().toLowerCase())
              : ['.jpg', '.jpeg', '.png', '.gif', '.svg', '.webp'];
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
  async uploadImage(@UploadedFile() file: any) {
    if (!file) throw new BadRequestException('Vui lòng chọn file');
    const originalName = decodeUploadedFileName(String(file.originalname));
    await assertSafeDiskUpload(file.path, originalName, file.mimetype, this.virusScan);
    return {
      message: 'Upload thành công',
      data: { url: `/uploads/${file.filename}`, filename: file.filename },
    };
  }
}
