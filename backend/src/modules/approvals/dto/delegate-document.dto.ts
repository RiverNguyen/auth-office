import { IsInt, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class DelegateDocumentDto {
  @ApiProperty({ description: 'ID người được chuyển để ký hộ' })
  @IsInt()
  @Min(1)
  @Type(() => Number)
  toUsername: string;
}
