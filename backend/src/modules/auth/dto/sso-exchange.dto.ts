import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SsoExchangeDto {
  @ApiProperty({
    description: 'One-time SSO code (64 hex chars)',
    example: 'a'.repeat(64),
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-fA-F0-9]{64}$/, {
    message: 'Mã đăng nhập SSO không hợp lệ',
  })
  code: string;

  @ApiPropertyOptional({ description: 'Ghi nhớ phiên đăng nhập' })
  @IsOptional()
  @IsBoolean()
  remember_me?: boolean;

  @ApiPropertyOptional({ description: 'Nhãn thiết bị', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  device_label?: string;
}
