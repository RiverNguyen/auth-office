import { IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ChatMessageDto {
  @ApiProperty({
    description: 'Câu hỏi bằng ngôn ngữ tự nhiên',
    example: 'Tìm quyết định tăng lương năm 2026',
  })
  @IsString()
  question: string;
}
