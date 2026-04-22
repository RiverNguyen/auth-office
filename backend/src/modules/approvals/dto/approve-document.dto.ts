import { IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class ApproveDocumentDto {
  @ApiPropertyOptional({ description: 'Ý kiến phê duyệt' })
  @IsOptional()
  @IsString()
  comment?: string;
}
