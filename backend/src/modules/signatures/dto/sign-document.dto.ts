import { IsInt, IsString, IsEnum, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SignDocumentDto {
  @ApiProperty({ description: 'ID chứng thư của user' })
  @IsInt()
  certId: number;

  @ApiProperty({ description: 'Chuỗi mã hóa/chữ ký điện tử (SHA-512 hash)' })
  @IsString()
  signatureHash: string;

  @ApiPropertyOptional({
    enum: ['soft_cert', 'usb_token'],
    default: 'soft_cert',
  })
  @IsOptional()
  @IsEnum(['soft_cert', 'usb_token'])
  signMethod?: string;
}
