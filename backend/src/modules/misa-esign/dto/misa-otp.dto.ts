import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';

export class MisaOtpDto {
  @ApiProperty({ example: 'user@misa.vn' })
  @IsString()
  userName!: string;

  @ApiProperty({ example: '123456' })
  @IsString()
  @Length(6, 6)
  code!: string;

  @ApiProperty({ example: 1, required: false, description: '1: SMS/Email, 2: App' })
  @IsOptional()
  @IsIn([1, 2])
  otpType?: number;
}
