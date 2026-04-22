import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString } from 'class-validator';

export class CustomerQueryDto {
  @ApiPropertyOptional({ description: 'Trang hiện tại' })
  @IsOptional()
  @IsInt()
  page?: number;

  @ApiPropertyOptional({ description: 'Số bản ghi mỗi trang' })
  @IsOptional()
  @IsInt()
  limit?: number;

  @ApiPropertyOptional({ description: 'Tìm theo tên hoặc email' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ['active', 'inactive'],
    description: 'Trạng thái',
  })
  @IsOptional()
  @IsString()
  status?: string;
}
