import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateIf,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// parentId/targetId: null hoặc bỏ trống = thư mục gốc
export class ListFsDto {
  @ApiPropertyOptional({ description: 'Bỏ trống = thư mục gốc' })
  @IsOptional()
  @IsUUID()
  parentId?: string;
}

export class CreateFolderDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @ApiProperty()
  @IsString()
  name: string;
}

export class UploadFsDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;
}

export class PresignUploadDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @ApiProperty()
  @IsString()
  name: string;

  @ApiProperty({
    description: 'Dung lượng (byte), dùng để kiểm tra hạn mức trước khi upload',
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  size: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  mimeType?: string;
}

export class ConfirmUploadDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @ApiProperty()
  @IsString()
  name: string;

  @ApiProperty({ description: 'storageKey nhận được từ /fs/presign' })
  @IsString()
  storageKey: string;
}

export class UpdateFsNodeDto {
  @ApiPropertyOptional({ description: 'Đổi tên' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Di chuyển: id thư mục đích, null = thư mục gốc, bỏ trống = không di chuyển',
  })
  @ValidateIf((_o, value) => value !== undefined && value !== null)
  @IsUUID()
  parentId?: string | null;
}

export class CopyFsNodeDto {
  @ApiPropertyOptional({
    nullable: true,
    description: 'Thư mục đích, null = thư mục gốc',
  })
  @IsOptional()
  @IsUUID()
  targetParentId?: string | null;
}
