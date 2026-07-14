import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class CreateUserDto {
  @ApiProperty({ example: 'NV001', description: 'Mã nhân viên (duy nhất)' })
  @IsString()
  @IsNotEmpty({ message: 'Mã nhân viên không được để trống' })
  employeeCode: string;

  @ApiProperty({ example: 'Nguyễn Văn A', description: 'Họ và tên đầy đủ' })
  @IsString()
  @IsNotEmpty({ message: 'Họ tên không được để trống' })
  fullName: string;

  @ApiProperty({
    example: 'nguyenvana',
    description: 'Tên đăng nhập (duy nhất)',
  })
  @IsString()
  @IsNotEmpty({ message: 'Tên đăng nhập không được để trống' })
  username: string;

  @ApiProperty({ example: 'nva@bateco.vn' })
  @IsEmail({}, { message: 'Email không hợp lệ' })
  email: string;

  @ApiPropertyOptional({
    example: 'Password@123',
    description:
      'Bỏ qua — mật khẩu do Supplier Auth quản lý. Giữ field để tương thích client cũ.',
  })
  @IsOptional()
  @IsString()
  @MinLength(6, { message: 'Mật khẩu phải có ít nhất 6 ký tự' })
  password?: string;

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

  @ApiPropertyOptional({ description: 'Mặc định ROLE_EMPLOYEE nếu bỏ trống' })
  @IsOptional()
  @IsInt()
  roleId?: number;

  @ApiPropertyOptional({ example: '0901234567' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ enum: ['active', 'inactive'], default: 'active' })
  @IsOptional()
  @IsEnum(['active', 'inactive'])
  status?: string;

  @ApiPropertyOptional({ description: 'Tên hiển thị (nickname)' })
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
