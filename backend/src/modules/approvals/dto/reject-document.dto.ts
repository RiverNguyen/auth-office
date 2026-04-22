import { IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RejectDocumentDto {
  @ApiProperty({ description: 'Lý do từ chối (tối thiểu 10 ký tự)' })
  @IsString()
  @MinLength(10)
  reason: string;
}
