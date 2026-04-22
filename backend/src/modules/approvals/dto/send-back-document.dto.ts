import { IsInt, IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class SendBackDocumentDto {
  @ApiPropertyOptional({ description: 'Lý do / ghi chú khi gửi lại' })
  @IsOptional()
  @IsString()
  comment?: string;

  @ApiPropertyOptional({
    description: 'ID file PDF bị từ chối (để gửi lại đúng file)',
    required: false,
  })
  @IsOptional()
  @IsInt()
  attachmentId?: number;
}
