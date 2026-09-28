import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class RecallDocumentDto {
  @ApiProperty({ description: 'Lý do thu hồi văn bản' })
  @IsString()
  @MinLength(1)
  reason: string;

  @ApiPropertyOptional({
    enum: ['draft', 'reopen'],
    description:
      'draft: về Nháp và hủy toàn bộ ký/duyệt. reopen: mở lại một bước để trình tiếp.',
  })
  @IsOptional()
  @IsIn(['draft', 'reopen'])
  mode?: 'draft' | 'reopen';

  @ApiPropertyOptional({
    description: 'stepOrder của bước muốn mở lại. Bắt buộc khi mode=reopen.',
  })
  @ValidateIf((dto) => (dto.mode ?? 'reopen') === 'reopen')
  @Type(() => Number)
  @IsInt()
  @Min(1)
  toStepOrder?: number;
}
