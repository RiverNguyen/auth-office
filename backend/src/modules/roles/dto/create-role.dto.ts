import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateRoleDto {
  @ApiProperty({ example: 'Trưởng phòng Kinh doanh' })
  @IsString()
  @IsNotEmpty({ message: 'Tên vai trò không được để trống' })
  name: string;

  @ApiProperty({
    example: 'DEPT_MANAGER_KD',
    description: 'Mã vai trò (viết hoa, không dấu, không cách)',
  })
  @IsString()
  @IsNotEmpty({ message: 'Mã vai trò không được để trống' })
  code: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Vai trò hệ thống — không thể xóa/sửa',
  })
  @IsOptional()
  @IsBoolean()
  isSystem?: boolean;
}
