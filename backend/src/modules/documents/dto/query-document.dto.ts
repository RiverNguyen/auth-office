import { IsOptional, IsInt, IsString, IsEnum, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class QueryDocumentDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @IsInt()
  @Min(1)
  limit?: number = 10;

  @ApiPropertyOptional({
    enum: [
      'draft',
      'submitted',
      'reviewing',
      'approved',
      'initial_signing',
      'signing',
      'signed',
      'publishing',
      'published',
      'uploaded',
      'rejected',
      'cancelled',
      'withdrawn',
      'recalled',
      'overdue',
    ],
  })
  @IsOptional()
  @IsEnum([
    'draft',
    'submitted',
    'reviewing',
    'approved',
    'initial_signing',
    'signing',
    'signed',
    'publishing',
    'published',
    'uploaded',
    'rejected',
    'cancelled',
    'withdrawn',
    'recalled',
    'overdue',
  ])
  status?: string;

  @ApiPropertyOptional({ description: 'Tìm theo số VB hoặc tiêu đề' })
  @IsOptional()
  @IsString()
  keyword?: string;

  @ApiPropertyOptional({
    description: 'Loại lọc: my_documents | incoming | outgoing | managed_all',
    enum: ['my_documents', 'incoming', 'outgoing', 'managed_all'],
  })
  @IsOptional()
  @IsString()
  filterType?: string;
}
