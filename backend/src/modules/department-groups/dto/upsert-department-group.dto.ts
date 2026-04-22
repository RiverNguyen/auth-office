import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class UpsertDepartmentGroupDto {
  @ApiProperty({ description: 'Phòng ban cha (department_id)' })
  @IsInt()
  @Min(1)
  @Type(() => Number)
  departmentId: number;

  @ApiProperty({ description: 'Mã nhóm' })
  @IsString()
  @MaxLength(30)
  code: string;

  @ApiProperty({ description: 'Tên nhóm' })
  @IsString()
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional({
    description: 'Tone hiển thị (teal|mustard|purple)',
    default: 'mustard',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  tone?: string;

  @ApiPropertyOptional({ description: 'Thứ tự' })
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  sortOrder?: number;

  @ApiPropertyOptional({
    description: 'Trạng thái (active|inactive)',
    default: 'active',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  status?: string;

  @ApiPropertyOptional({
    description: 'Danh sách userId thuộc nhóm (cho phép chọn nhiều nhân viên)',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @Type(() => Number)
  memberUserIds?: number[];
}
