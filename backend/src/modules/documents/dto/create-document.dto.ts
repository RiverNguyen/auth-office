import { Type } from 'class-transformer';
import {
  IsString,
  IsInt,
  IsOptional,
  IsEnum,
  IsNumber,
  Min,
  IsObject,
  IsArray,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateDocumentDto {
  @ApiProperty({
    description: 'Tiêu đề văn bản',
    example: 'Quyết định tăng lương Q1/2026',
  })
  @IsString()
  title: string;

  @ApiPropertyOptional({
    description: 'Số/Ký hiệu văn bản (nếu để trống hệ thống sẽ tự sinh)',
    example: 'VB-2026-0012',
  })
  @IsOptional()
  @IsString()
  documentNumber?: string;

  @ApiProperty({ description: 'ID loại văn bản' })
  @IsInt()
  documentTypeId: number;

  @ApiPropertyOptional({ description: 'ID luồng trình ký' })
  @IsOptional()
  @IsInt()
  workflowId?: number;

  @ApiPropertyOptional({ description: 'Nội dung HTML' })
  @IsOptional()
  @IsString()
  content?: string;

  @ApiPropertyOptional({ description: 'Khóa file nháp DOCX ONLYOFFICE' })
  @IsOptional()
  @IsString()
  officeDraftKey?: string;

  @ApiPropertyOptional({
    enum: ['thuong', 'khan', 'hoa_toc'],
    default: 'thuong',
  })
  @IsOptional()
  @IsEnum(['thuong', 'khan', 'hoa_toc'])
  urgency?: string;

  @ApiPropertyOptional({
    enum: ['cong_khai', 'mat', 'toi_mat'],
    default: 'cong_khai',
  })
  @IsOptional()
  @IsEnum(['cong_khai', 'mat', 'toi_mat'])
  confidentiality?: string;

  @ApiPropertyOptional({
    description: 'Ngày văn bản bắt đầu có hiệu lực',
    example: '2026-07-27T00:00:00.000Z',
  })
  @IsOptional()
  @IsString()
  effectiveDate?: string;

  @ApiPropertyOptional({
    description: 'Ngày văn bản hết hiệu lực',
    example: '2026-12-31T00:00:00.000Z',
  })
  @IsOptional()
  @IsString()
  expiryDate?: string;

  @ApiPropertyOptional({
    description: 'Số ngày nhắc trước khi văn bản hết hiệu lực',
    example: 7,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  expiryReminderDays?: number;

  @ApiPropertyOptional({
    description: 'ID phòng ban / đơn vị nhận đơn (Nơi nhận) local',
  })
  @IsOptional()
  @IsInt()
  receiverDepartmentId?: number;

  @ApiPropertyOptional({
    description: 'Danh sách ID phòng ban / đơn vị nhận đơn local',
    type: [Number],
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  receiverDepartmentIds?: number[];

  @ApiPropertyOptional({
    description: 'ID phòng ban Bravo / đơn vị nhận đơn (Nơi nhận)',
  })
  @IsOptional()
  @IsInt()
  receiverBravoDepartmentId?: number;

  @ApiPropertyOptional({
    description: 'Danh sách ID phòng ban Bravo / đơn vị nhận đơn',
    type: [Number],
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  receiverBravoDepartmentIds?: number[];

  @ApiPropertyOptional({
    description: 'Phạm vi nhận thông báo cho văn bản upload',
    enum: ['public', 'department', 'private', 'mixed'],
  })
  @IsOptional()
  @IsEnum(['public', 'department', 'private', 'mixed'])
  uploadAudience?: 'public' | 'department' | 'private' | 'mixed';

  @ApiPropertyOptional({
    description:
      'Danh sách người nhận cụ thể (username hoặc id số Supplier legacy) cho upload private',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  uploadRecipientUserIds?: Array<string | number>;

  @ApiPropertyOptional({
    description: 'Danh sách ID phòng ban Bravo được phép xem văn bản',
    type: [Number],
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  viewerBravoDepartmentIds?: number[];

  @ApiPropertyOptional({
    description:
      'Danh sách người dùng được phép xem văn bản (username hoặc id số Supplier legacy)',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  viewerUserIds?: Array<string | number>;

  @ApiPropertyOptional({
    description: 'Giá trị hợp đồng (VNĐ), dùng cho điều kiện bước luồng',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  contractValue?: number;

  @ApiPropertyOptional({
    description: 'Ghi đè người xử lý theo từng bước, dạng map stepId -> username',
    type: Object,
  })
  @IsOptional()
  @IsObject()
  specificAssignees?: Record<string, number>;

  @ApiPropertyOptional({
    description:
      'Ghi đè ký nháy theo bước khi tạo văn bản, dạng map stepId -> true/false',
    type: Object,
  })
  @IsOptional()
  @IsObject()
  stepInitialSignOverrides?: Record<string, boolean>;
}
