import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsInt } from 'class-validator';

export class AssignPermissionsDto {
  @ApiProperty({ description: 'ID của vai trò cần cập nhật quyền' })
  @IsInt()
  roleId: number;

  @ApiProperty({
    type: [Number],
    description:
      'Danh sách ID quyền hạn (gửi mảng rỗng [] để xóa toàn bộ quyền)',
  })
  @IsArray()
  @IsInt({ each: true })
  permissionIds: number[];
}
