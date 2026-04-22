import { IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class RejectSignDto {
  @ApiPropertyOptional({ description: 'Lý do từ chối ký' })
  @IsOptional()
  @IsString()
  reason?: string;
}
