import { ArrayMaxSize, IsArray, IsString, IsNotEmpty, IsOptional, IsNumber } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class MisaInitDto {
  @ApiProperty({ example: 123 })
  @IsNumber()
  @IsNotEmpty()
  documentId: number;

  @ApiProperty({ example: 'cert-id-123' })
  @IsString()
  @IsNotEmpty()
  certificateId: string;

  @ApiProperty({ example: 'user@misa.vn', required: false, description: 'Bỏ trống: BE dùng tài khoản đã lưu ở Cấu hình Ký số' })
  @IsString()
  @IsOptional()
  userName?: string;

  @ApiProperty({ example: 'password123', required: false, description: 'Bỏ trống: BE dùng tài khoản đã lưu ở Cấu hình Ký số' })
  @IsString()
  @IsOptional()
  password?: string;

  @ApiProperty({ example: 'Bearer eyJ...', required: false, description: 'Bỏ trống: BE dùng tài khoản đã lưu ở Cấu hình Ký số' })
  @IsString()
  @IsOptional()
  accessToken?: string;

  @ApiProperty({
    required: false,
    description: 'Ảnh chữ ký base64 (có/không prefix data:). Bỏ trống: ảnh MISA đầu tiên đã lưu',
  })
  @IsString()
  @IsOptional()
  signatureImageBase64?: string;

  @ApiProperty({
    description: 'ID 1 file PDF cần ký (cũ, vẫn dùng được; ưu tiên attachmentIds)',
    required: false,
  })
  @IsNumber()
  @IsOptional()
  attachmentId?: number;

  @ApiProperty({
    description:
      'Các file PDF ký trong cùng 1 giao dịch (1 lần xác nhận trên app MISA). ' +
      'Bỏ trống cả attachmentIds và attachmentId: ký mọi PDF có vị trí chữ ký nháp của người ký.',
    required: false,
    type: [Number],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsNumber({}, { each: true })
  attachmentIds?: number[];
}
