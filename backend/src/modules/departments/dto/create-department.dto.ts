import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class CreateDepartmentDto {
  @ApiProperty({ example: 'Phòng Kinh doanh' })
  @IsString()
  @IsNotEmpty({ message: 'Tên phòng ban không được để trống' })
  name: string;

  @ApiProperty({ example: 'KD' })
  @IsString()
  @IsNotEmpty({ message: 'Mã phòng ban không được để trống' })
  code: string;

  @ApiPropertyOptional({
    description: 'ID phòng ban cha (nếu là phòng ban con)',
  })
  @IsOptional()
  @IsInt()
  parentId?: number;

  @ApiPropertyOptional({ description: 'Username người quản lý phòng ban' })
  @IsOptional()
  @IsString()
  managerUsername?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    description:
      "Loại phòng ban: board | block | department (không dùng 'group')",
    default: 'department',
  })
  @IsOptional()
  @IsIn(['board', 'block', 'department'])
  type?: string;

  @ApiPropertyOptional({ default: 0, description: 'Thứ tự sắp xếp' })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({
    default: 'active',
    description: 'Trạng thái: active | inactive',
  })
  @IsOptional()
  @IsIn(['active', 'inactive'])
  status?: string;

  @ApiPropertyOptional({ description: 'Danh sách ID lĩnh vực (DomainIds)' })
  @IsOptional()
  @IsInt({ each: true })
  domainIds?: number[];
}
