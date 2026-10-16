import {
  IsString,
  IsOptional,
  IsBoolean,
  IsObject,
  IsNotEmpty,
  Matches,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateDigitalSignatureAppDto {
  @ApiProperty({ maxLength: 50 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name: string;

  @ApiProperty({
    maxLength: 50,
    description: 'Code chỉ gồm chữ in hoa, số và dấu gạch dưới',
    example: 'MISA_ESIGN',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  @Matches(/^[A-Z0-9_]+$/, {
    message: 'Code chỉ gồm chữ in hoa, số và dấu gạch dưới',
  })
  code: string;

  @ApiProperty({ maxLength: 50 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  label: string;

  @ApiProperty({ description: 'URL template kết nối CA' })
  @IsString()
  @IsNotEmpty()
  urlTemplate: string;

  @ApiPropertyOptional({ type: Object, description: 'Cấu hình API bổ sung' })
  @IsObject()
  @IsOptional()
  apiConfig?: any;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isEnabled?: boolean;
}
