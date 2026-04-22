import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export interface CreateLogDto {
  userId?: number;
  branchId?: number;
  action: string;
  module: string;
  description?: string;
  ipAddress?: string;
  userAgent?: string;
  requestMethod?: string;
  requestUrl?: string;
  requestData?: any;
  responseCode?: number;
  severity?: string;
}

@Injectable()
export class SystemLogService {
  constructor(private readonly prisma: PrismaService) {}

  async createLog(data: CreateLogDto) {
    return this.prisma.systemLog.create({
      data: {
        userId: data.userId,
        branchId: data.branchId,
        action: data.action,
        module: data.module,
        description: data.description,
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
        requestMethod: data.requestMethod,
        requestUrl: data.requestUrl,
        requestData: data.requestData,
        responseCode: data.responseCode,
        severity: data.severity ?? 'info',
      },
    });
  }
}
