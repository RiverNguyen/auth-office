import { IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class DelegateDocumentDto {
  @ApiProperty({
    description: 'Username người được chuyển để ký hộ (= `id` trong GET /users)',
    example: 'nguyenvana',
  })
  @IsString()
  @IsNotEmpty()
  toUsername: string;
}
