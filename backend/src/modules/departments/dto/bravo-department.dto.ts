import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class UpsertBravoDepartmentDto {
  @ApiProperty({ example: 'KD' })
  @IsString()
  @IsNotEmpty({ message: 'Mã phòng ban không được để trống' })
  @MaxLength(20)
  code: string;

  @ApiProperty({ example: 'Phòng kinh doanh' })
  @IsString()
  @IsNotEmpty({ message: 'Tên phòng ban không được để trống' })
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name2?: string;

  @ApiPropertyOptional({ example: 'A01' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  branchCode?: string;

  @ApiPropertyOptional({ description: 'Bravo Id của cấp trên; bỏ trống = gốc (-1)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  parentId?: number | null;
}
