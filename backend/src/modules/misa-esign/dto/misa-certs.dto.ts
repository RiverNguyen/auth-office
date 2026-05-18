import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class MisaCertsDto {
  @ApiProperty({ example: 'Bearer ...', required: false })
  @IsOptional()
  @IsString()
  accessToken?: string;

  @ApiProperty({ example: 'user@misa.vn', required: false })
  @IsOptional()
  @IsString()
  userName?: string;

  @ApiProperty({ example: 'password123', required: false })
  @IsOptional()
  @IsString()
  password?: string;
}
