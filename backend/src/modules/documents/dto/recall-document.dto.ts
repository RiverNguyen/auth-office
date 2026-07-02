import { IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RecallDocumentDto {
  @ApiProperty({ description: 'Lý do thu hồi văn bản' })
  @IsString()
  @MinLength(1)
  reason: string;
}
