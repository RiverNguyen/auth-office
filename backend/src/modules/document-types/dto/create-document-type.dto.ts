import {
  IsString,
  IsOptional,
  IsInt,
  IsEnum,
  IsArray,
  ArrayUnique,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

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

  @ApiPropertyOptional({
    description:
      'Danh sách phòng ban được phép sử dụng loại văn bản. Để trống = dùng cho tất cả phòng ban',
    type: [Number],
  })
  @IsOptional()
  @Type(() => Number)
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  departmentIds?: number[];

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
