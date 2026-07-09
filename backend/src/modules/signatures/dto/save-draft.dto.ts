import {
  IsArray,
  IsInt,
  IsNumber,
  IsString,
  IsOptional,
  ValidateNested,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

class SignatureItemDto {
  @ApiProperty({ description: 'ID của tệp PDF đính kèm' })
  @IsInt()
  attachmentId: number;

  @ApiProperty({ description: 'Trang đặt chữ ký (1-indexed)' })
  @IsInt()
  @Min(1)
  page: number;

  @ApiProperty({ description: 'Tọa độ X tương đối (0.0 - 1.0)' })
  @IsNumber()
  @Min(0)
  @Max(1)
  xPercent: number;

  @ApiProperty({ description: 'Tọa độ Y tương đối (0.0 - 1.0)' })
  @IsNumber()
  @Min(0)
  @Max(1)
  yPercent: number;

  @ApiProperty({ description: 'Chiều rộng tương đối (0.0 - 1.0)' })
  @IsNumber()
  @Min(0)
  @Max(1)
  wPercent: number;

  @ApiProperty({ description: 'Chiều cao tương đối (0.0 - 1.0)' })
  @IsNumber()
  @Min(0)
  @Max(1)
  hPercent: number;

  @ApiProperty({ description: 'Loại chữ ký: INTERNAL, INITIAL hoặc APPROVAL' })
  @IsString()
  signatureType: string;

  @ApiProperty({
    description: 'Chốt tọa độ, không cho sửa nữa',
    required: false,
  })
  @IsOptional()
  isConfirmed?: boolean;
}

export class SaveDraftDto {
  @ApiProperty({
    description: 'Nguồn client gửi tọa độ: web | mobile (mặc định: web)',
    required: false,
    enum: ['web', 'mobile'],
  })
  @IsOptional()
  @IsString()
  clientSource?: 'web' | 'mobile';

  @ApiProperty({
    description:
      'ID của tệp đính kèm mục tiêu (bắt buộc nếu muốn xóa sạch chữ ký)',
    required: false,
  })
  @IsOptional()
  @IsInt()
  attachmentId?: number;

  @ApiProperty({
    type: [SignatureItemDto],
    description: 'Danh sách tọa độ chữ ký cho từng file PDF',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SignatureItemDto)
  signatures: SignatureItemDto[];
}
