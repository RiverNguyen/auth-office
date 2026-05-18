import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class MisaResendOtpDto {
  @ApiProperty({ example: 'user@misa.vn' })
  @IsString()
  userName!: string;

  @ApiProperty({ example: 'vi-VN', required: false })
  @IsOptional()
  @IsString()
  language?: string;
}
