import { IsInt, IsString, Min, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class RecallDocumentDto {
  @ApiProperty({ description: 'Lý do thu hồi văn bản' })
  @IsString()
  @MinLength(1)
  reason: string;

  @ApiProperty({
    description:
      'stepOrder của bước muốn thu hồi về (làm lại từ bước này trở đi)',
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  toStepOrder: number;
}
