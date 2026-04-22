import { IsString, IsOptional, IsDateString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdatePublishInfoDto {
  @ApiProperty({ example: '2026-03-31', required: false })
  @IsOptional()
  @IsDateString()
  publishDate?: string;

  @ApiProperty({ example: '01/2026/QĐ-BGĐ', required: false })
  @IsOptional()
  @IsString()
  publishNumber?: string;

  @ApiProperty({ example: 'Cập nhật ngày ban hành chính xác', required: false })
  @IsOptional()
  @IsString()
  notes?: string;
}
