import { Transform } from 'class-transformer';
import { IsArray, IsEnum, IsInt, IsOptional, IsString } from 'class-validator';

export class CreateRepositoryFileDto {
  @IsString()
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsEnum(['public', 'private'])
  visibility: 'public' | 'private';

  @IsOptional()
  @Transform(({ value }) => {
    if (Array.isArray(value)) return value.map(Number);
    if (typeof value === 'string' && value.trim()) {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed.map(Number) : [];
      } catch {
        return value.split(',').map((item) => Number(item.trim()));
      }
    }
    return [];
  })
  @IsArray()
  @IsInt({ each: true })
  viewerUserIds?: number[];
}
