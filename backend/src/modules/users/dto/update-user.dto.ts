import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
} from 'class-validator';

export class UpdateUserDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fullName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail({}, { message: 'Email không hợp lệ' })
  email?: string;

  @ApiPropertyOptional({ description: 'Danh sách Bravo B20Dept Id', type: [Number] })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  bravoDepartmentIds?: number[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  departmentId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  positionId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  roleId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ enum: ['active', 'inactive'] })
  @IsOptional()
  @IsEnum(['active', 'inactive'])
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  displayName?: string;

  @ApiPropertyOptional({ description: 'Ngày sinh (ISO date string)' })
  @IsOptional()
  @IsString()
  birthDate?: string;

  @ApiPropertyOptional({ description: 'Quê quán' })
  @IsOptional()
  @IsString()
  hometown?: string;

  @ApiPropertyOptional({ description: 'Ngày vào công ty (ISO date string)' })
  @IsOptional()
  @IsString()
  joinDate?: string;

  @ApiPropertyOptional({ description: 'Số điện thoại nhắn tin' })
  @IsOptional()
  @IsString()
  notificationPhone?: string;

  @ApiPropertyOptional({ description: 'Mã hiệu USB token' })
  @IsOptional()
  @IsString()
  usbTokenCode?: string;

  @ApiPropertyOptional({ description: 'Số điện thoại ký CA' })
  @IsOptional()
  @IsString()
  caPhone?: string;

  @ApiPropertyOptional({ description: 'Kích hoạt chứng thư số' })
  @IsOptional()
  @IsBoolean()
  certActivated?: boolean;
}
