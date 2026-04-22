import { IsString, IsOptional, IsInt, IsEnum } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateDocumentTypeDto {
  @ApiProperty({ description: 'Tên loại văn bản', example: 'Quyết định' })
  @IsString()
  name: string;

  @ApiProperty({ description: 'Mã loại văn bản', example: 'QD' })
  @IsString()
  code: string;

  @ApiPropertyOptional({ description: 'Mô tả' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: 'ID luồng trình ký mặc định' })
  @IsOptional()
  @IsInt()
  defaultWorkflowId?: number;

  @ApiPropertyOptional({ description: 'Template HTML mặc định' })
  @IsOptional()
  @IsString()
  template?: string;

  @ApiPropertyOptional({ description: 'Màu sắc nhãn', example: 'blue' })
  @IsOptional()
  @IsString()
  color?: string;

  @ApiPropertyOptional({
    description: 'Tiền tố số hiệu',
    example: 'CV-{YYYY}-{SEQ}',
  })
  @IsOptional()
  @IsString()
  prefix?: string;

  @ApiPropertyOptional({ enum: ['active', 'inactive'], default: 'active' })
  @IsOptional()
  @IsEnum(['active', 'inactive'])
  status?: string;
}
