import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class FinalizeSigningDto {
  @ApiPropertyOptional({
    description:
      'ID phiên ký CA thật đã hoàn tất để đối soát trước khi finalize',
  })
  @IsOptional()
  @IsString()
  sessionId?: string;

  @ApiPropertyOptional({
    description:
      'Ảnh chữ ký (base64 hoặc data URL) dùng đóng dấu PDF cho ký nháy / ký duyệt ảnh',
  })
  @IsOptional()
  @IsString()
  signatureImageBase64?: string;

  @ApiPropertyOptional({
    description: 'Nhận xét / ý kiến của người ký khi xác nhận ký (tuỳ chọn)',
  })
  @IsOptional()
  @IsString()
  comment?: string;

  @ApiPropertyOptional({
    description: 'Thông tin chứng thư từ MISA sau khi ký thành công',
  })
  @IsOptional()
  misaData?: {
    certSerial: string;
    certSubject: string;
    signatureHash: string;
    transactionId: string;
    accessToken?: string;
    signatureImageBase64?: string;
  };
}
