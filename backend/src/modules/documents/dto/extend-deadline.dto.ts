import { IsDateString, IsInt, IsOptional, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class ExtendDeadlineDto {
  @ApiPropertyOptional({
    description: 'Thời hạn mới (ISO date-time). Bỏ qua nếu dùng extendHours',
  })
  @IsOptional()
  @IsDateString()
  newDeadline?: string;

  @ApiPropertyOptional({
    description:
      'Số giờ gia hạn thêm kể từ deadline hiện tại (hoặc hiện tại nếu đã quá hạn). Bỏ qua nếu dùng newDeadline',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  extendHours?: number;
}
