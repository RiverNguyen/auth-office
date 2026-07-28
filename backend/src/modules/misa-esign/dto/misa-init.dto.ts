import { IsString, IsNotEmpty, IsOptional, IsNumber } from 'class-validator';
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

  @ApiProperty({ example: 'user@misa.vn' })
  @IsString()
  @IsOptional()
  userName?: string;

  @ApiProperty({ example: 'password123' })
  @IsString()
  @IsOptional()
  password?: string;

  @ApiProperty({ example: 'Bearer eyJ...' })
  @IsString()
  @IsOptional()
  accessToken?: string;

  @ApiProperty({ description: 'Ảnh chữ ký base64 (không prefix data:)' })
  @IsString()
  @IsOptional()
  signatureImageBase64?: string;

  @ApiProperty({
    description: 'ID file PDF cần ký (mặc định: file PDF đầu tiên)',
    required: false,
  })
  @IsNumber()
  @IsOptional()
  attachmentId?: number;
}
