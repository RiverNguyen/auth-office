import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsString,
  MaxLength,
} from 'class-validator';

export class UnreadCountsDto {
  @ApiProperty({
    type: [String],
    example: ['123', '456'],
    description: 'user_id chung (id user Bateco Supplier), 1–100 phần tử',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  user_ids!: string[];
}
