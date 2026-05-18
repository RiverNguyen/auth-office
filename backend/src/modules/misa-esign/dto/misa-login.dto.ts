import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class MisaLoginDto {
  @ApiProperty({ example: 'user@misa.vn', required: false })
  @IsString()
  @IsOptional()
  userName?: string;

  @ApiProperty({ example: 'password123', required: false })
  @IsString()
  @IsOptional()
  password?: string;
}
