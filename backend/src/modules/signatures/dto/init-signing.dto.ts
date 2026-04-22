import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional } from 'class-validator';

export class InitSigningDto {
  @ApiProperty({ description: 'ID văn bản cần ký' })
  @IsInt()
  documentId: number;

  @ApiPropertyOptional({
    description: 'Nhà cung cấp ký số',
    enum: ['VNPT_SMARTCA', 'VIETTEL_CA', 'FPT_CA', 'BKAV_CA', 'MISA_ESIGN'],
  })
  @IsOptional()
  @IsIn(['VNPT_SMARTCA', 'VIETTEL_CA', 'FPT_CA', 'BKAV_CA', 'MISA_ESIGN'])
  provider?: string;
}
