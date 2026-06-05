import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { WorkflowStepDto } from './create-workflow.dto';

export class CloneWorkflowForDocumentDto {
  @ApiProperty({ description: 'ID mẫu luồng gốc' })
  @IsInt()
  sourceWorkflowId: number;

  @ApiProperty({ type: [WorkflowStepDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkflowStepDto)
  steps: WorkflowStepDto[];

  @ApiPropertyOptional({
    description: 'Nhãn ngắn (tiêu đề VB) để đặt tên bản sao',
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;
}
