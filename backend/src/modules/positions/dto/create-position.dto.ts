import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class CreatePositionDto {
  @ApiProperty({ example: 'Trưởng phòng' })
  @IsString()
  @IsNotEmpty({ message: 'Tên chức danh không được để trống' })
  name: string;

  @ApiProperty({ example: 'TRUONG_PHONG' })
  @IsString()
  @IsNotEmpty({ message: 'Mã chức danh không được để trống' })
  code: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    default: 1,
    minimum: 1,
    maximum: 10,
    description: 'Cấp bậc (1 = thấp nhất, 10 = cao nhất)',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  level?: number;
}
