import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// ── API nội bộ (Portal) — tên trường snake_case theo hợp đồng ───────────────

export class InternalUploadDto {
  @ApiProperty({ description: 'Nhân viên sở hữu tài liệu' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  supplier_user_id: number;

  @ApiProperty({ description: 'supplier_user_id của người thực hiện upload' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  uploaded_by: number;

  @ApiPropertyOptional({
    description: 'Tên hiển thị; mặc định là tên file gửi lên',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  original_name?: string;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string;

  @ApiPropertyOptional({
    description:
      'Thời điểm upload gốc (ISO 8601), chỉ dùng khi chuyển dữ liệu cũ',
  })
  @IsOptional()
  @IsISO8601()
  created_at?: string;

  @ApiPropertyOptional({ example: 'portal:employee_document:57' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  external_key?: string;

  @ApiProperty({ type: 'string', format: 'binary' })
  file?: unknown;
}

export class InternalListDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  supplier_user_id: number;

  @ApiPropertyOptional({ enum: ['portal', 'office'] })
  @IsOptional()
  @IsIn(['portal', 'office'])
  source?: 'portal' | 'office';
}

export class InternalDeleteDto {
  @ApiProperty({ description: 'supplier_user_id của người thực hiện' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  deleted_by: number;
}

// ── Giao diện Office ────────────────────────────────────────────────────────

export class HrListDto {
  @ApiPropertyOptional({
    description: 'Username nhân viên (HR); bỏ trống = của mình',
  })
  @IsOptional()
  @IsString()
  employee?: string;

  @ApiPropertyOptional({ description: 'Bỏ trống = gốc folder nhân viên' })
  @IsOptional()
  @IsUUID()
  parentId?: string;
}

export class HrEmployeeDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  employee?: string;
}

export class HrCreateFolderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  employee?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @ApiProperty()
  @IsString()
  name: string;
}

export class HrUploadDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  employee?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  parentId?: string;

  @ApiProperty({ type: 'string', format: 'binary' })
  file?: unknown;
}

export class HrUpdateDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ nullable: true, description: 'null = chuyển về gốc' })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;
}

export class HrZipItemDto {
  @ApiProperty({ description: 'Username nhân viên sở hữu' })
  @IsString()
  employee: string;

  @ApiPropertyOptional({
    description: 'UUID file/folder; bỏ trống = cả hồ sơ nhân viên',
  })
  @IsOptional()
  @IsUUID()
  id?: string;
}

export class HrZipDto {
  @ApiProperty({ type: [HrZipItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => HrZipItemDto)
  items: HrZipItemDto[];
}
