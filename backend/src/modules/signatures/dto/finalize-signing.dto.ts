import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class FinalizeSigningDto {
  @ApiPropertyOptional({
    description:
      'ID phiên ký CA thật đã hoàn tất để đối soát trước khi finalize',
  })
  @IsOptional()
  @IsString()
  sessionId?: string;
}
