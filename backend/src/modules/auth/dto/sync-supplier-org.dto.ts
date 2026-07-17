import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Min } from 'class-validator';

/** Đồng bộ phòng ban / chức danh từ Supplier profile → user_profile. */
export class SyncSupplierOrgDto {
  @ApiPropertyOptional({ description: 'Bravo department id (dept_id từ /me)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  dept_id?: number;

  @ApiPropertyOptional({ description: 'Tên phòng ban (dept_name từ /me)' })
  @IsOptional()
  @IsString()
  dept_name?: string;

  @ApiPropertyOptional({
    description: 'Bravo RowId chức danh (row_id_job_position từ /me)',
  })
  @IsOptional()
  @IsString()
  row_id_job_position?: string;

  @ApiPropertyOptional({
    description: 'Tên chức danh (job_position_name từ /me)',
  })
  @IsOptional()
  @IsString()
  job_position_name?: string;
}
