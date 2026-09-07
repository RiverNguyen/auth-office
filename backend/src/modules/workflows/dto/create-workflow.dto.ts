import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

/** Khớp với UI Admin + logic resolve trong documents/approvals service */
export const WORKFLOW_STEP_ASSIGNEE_TYPES = [
  'user',
  'role',
  'position',
  'department_head',
  'block_head',
  'tgd',
  'ptgd',
] as const;

function toOptionalAssigneeId({ value }: { value: unknown }): string | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  return String(value);
}

export class WorkflowStepAssigneeDto {
  @ApiProperty({ description: 'Thứ tự ký trong bước (1, 2, 3...)' })
  @IsInt()
  signOrder: number;

  @ApiProperty({ enum: [...WORKFLOW_STEP_ASSIGNEE_TYPES] })
  @IsIn([...WORKFLOW_STEP_ASSIGNEE_TYPES])
  assigneeType: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(toOptionalAssigneeId)
  @IsString()
  assigneeId?: string;

  @ApiPropertyOptional({ description: 'Thời hạn xử lý (giờ)' })
  @IsOptional()
  @IsInt()
  deadlineHours?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  allowDelegate?: boolean;
}

export class WorkflowStepDto {
  @ApiProperty({ description: 'Thứ tự bước' })
  @IsInt()
  stepOrder: number;

  @ApiProperty({ example: 'Văn thư xét duyệt' })
  @IsString()
  @IsNotEmpty()
  stepName: string;

  @ApiProperty({
    enum: ['submit', 'review', 'approve', 'sign', 'initial_sign', 'publish'],
  })
  @IsEnum(['submit', 'review', 'approve', 'sign', 'initial_sign', 'publish'])
  actionType: string;

  @ApiProperty({
    enum: [...WORKFLOW_STEP_ASSIGNEE_TYPES],
    description: 'Loại người thực hiện bước này',
  })
  @IsIn([...WORKFLOW_STEP_ASSIGNEE_TYPES])
  assigneeType: string;

  @ApiPropertyOptional({
    description:
      'Username (user) hoặc ID vai trò / chức danh / phòng ban dạng string (role/position/department_head)',
  })
  @IsOptional()
  @Transform(toOptionalAssigneeId)
  @IsString()
  assigneeId?: string;

  @ApiPropertyOptional({ description: 'Thời hạn xử lý (giờ)' })
  @IsOptional()
  @IsInt()
  deadlineHours?: number;

  @ApiPropertyOptional({ default: false, description: 'Cho phép uỷ quyền ký' })
  @IsOptional()
  @IsBoolean()
  allowDelegate?: boolean;

  @ApiPropertyOptional({
    description:
      'Bước gửi lại (stepOrder). VD: bước 4 có thể gửi lại bước 3 để giám đốc xem lại',
  })
  @IsOptional()
  @IsInt()
  sendBackToStep?: number;

  @ApiPropertyOptional({
    type: [WorkflowStepAssigneeDto],
    description:
      'Danh sách người ký tuần tự trong bước (nếu cần nhiều người ký)',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkflowStepAssigneeDto)
  assignees?: WorkflowStepAssigneeDto[];

  @ApiPropertyOptional({
    description:
      'Các điều kiện bổ sung (ví dụ: danh sách nhận email khi bước hoàn thành)',
    type: Object,
  })
  @IsOptional()
  @IsObject()
  conditions?: any;
}

export class CreateWorkflowDto {
  @ApiProperty({ example: 'Luồng duyệt Công văn nội bộ' })
  @IsString()
  @IsNotEmpty({ message: 'Tên luồng không được để trống' })
  name: string;

  @ApiPropertyOptional({ example: 'WF_CV_NOI_BO' })
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    description: 'ID loại văn bản mặc định cho luồng này',
  })
  @IsOptional()
  @IsInt()
  documentTypeId?: number;

  @ApiPropertyOptional({
    description: 'Danh sách loại văn bản áp dụng; để trống = tất cả',
    type: [Number],
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  documentTypeIds?: number[];

  @ApiPropertyOptional({
    enum: ['active', 'draft', 'inactive'],
    description: 'Trạng thái luồng',
  })
  @IsOptional()
  @IsEnum(['active', 'draft', 'inactive'])
  status?: string;

  @ApiPropertyOptional({ description: 'ID Lĩnh vực (Domain) — legacy' })
  @IsOptional()
  @IsInt()
  domainId?: number;

  @ApiPropertyOptional({
    description:
      'Danh sách ID phòng ban Bravo áp dụng luồng (để trống = tất cả phòng ban)',
    type: [Number],
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  bravoDepartmentIds?: number[];

  @ApiProperty({
    type: [WorkflowStepDto],
    description: 'Danh sách các bước trong luồng',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkflowStepDto)
  steps: WorkflowStepDto[];
}
