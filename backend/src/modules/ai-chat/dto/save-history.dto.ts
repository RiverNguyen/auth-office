import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsOptional } from 'class-validator';

export class SaveHistoryDto {
  @ApiPropertyOptional({
    description:
      'Danh sách phiên chat của user, được lưu nguyên trạng để khôi phục lịch sử.',
    type: [Object],
    example: [
      {
        id: 1712400000000,
        title: 'Văn bản nào tôi đã ký?',
        createdAt: 1712400000000,
        updatedAt: 1712400300000,
        messages: [
          {
            id: 1712400000001,
            role: 'user',
            text: 'Văn bản nào tôi đã ký?',
            time: '13:20',
          },
        ],
      },
    ],
  })
  @IsOptional()
  @IsArray()
  sessions?: any[];
}
