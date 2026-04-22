import { IsString, IsDateString, IsOptional, IsArray } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PublishDocumentDto {
  @ApiProperty({ description: 'Số ban hành chính thức', example: '123/QĐ-BGD' })
  @IsString()
  publishNumber: string;

  @ApiProperty({ description: 'Ngày ban hành' })
  @IsDateString()
  publishDate: string;

  @ApiPropertyOptional({
    description: 'Danh sách ID department/user nhận VB',
    type: [Number],
  })
  @IsOptional()
  @IsArray()
  distributionList?: number[];

  @ApiPropertyOptional({ description: 'Ghi chú ban hành' })
  @IsOptional()
  @IsString()
  notes?: string;
}
