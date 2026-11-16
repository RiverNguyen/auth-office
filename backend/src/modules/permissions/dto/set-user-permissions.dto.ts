import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsInt } from 'class-validator';

export class SetUserPermissionsDto {
  @ApiProperty({
    type: [Number],
    description: 'ID quyền cho thêm ngoài quyền của vai trò',
  })
  @IsArray()
  @IsInt({ each: true })
  grants: number[];

  @ApiProperty({
    type: [Number],
    description:
      'ID quyền chặn dù vai trò có (gửi [] cả hai mảng để về đúng theo vai trò)',
  })
  @IsArray()
  @IsInt({ each: true })
  denies: number[];
}
