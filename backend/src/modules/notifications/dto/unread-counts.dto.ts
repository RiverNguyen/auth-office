import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsString,
  Matches,
} from 'class-validator';

export const USER_ID_PATTERN = /^[1-9]\d{0,17}$/;

export class UnreadCountsDto {
  @ApiProperty({
    type: [String],
    example: ['501', '502'],
    minItems: 1,
    maxItems: 100,
    uniqueItems: true,
    items: { type: 'string', pattern: USER_ID_PATTERN.source },
    description: 'user_id chung (id user Bateco Supplier)',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(USER_ID_PATTERN, { each: true })
  user_ids!: string[];
}

const TYPES = [
  'document.pending_sign',
  'document.pending_review',
  'document.sent_back',
  'document.status_changed',
  'system.announcement',
];

export class MobileNotificationItemDto {
  @ApiProperty({ example: '11672', maxLength: 64 })
  id!: string;
  @ApiProperty({ enum: ['boffice'] })
  source!: string;
  @ApiProperty({ enum: TYPES })
  type!: string;
  @ApiProperty({ maxLength: 100, example: 'Văn bản TEST-S124-008 bị trả lại' })
  title!: string;
  @ApiProperty({ maxLength: 240 })
  body!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    example: '/system/documents/389',
  })
  url!: string | null;
  @ApiProperty()
  read!: boolean;
  @ApiProperty({ format: 'date-time', example: '2026-12-02T09:30:00+07:00' })
  created_at!: string;
  @ApiProperty({ type: 'array', items: { type: 'object' }, example: [] })
  actions!: unknown[];
}

export class MobileNotificationListDto {
  @ApiProperty({ type: [MobileNotificationItemDto] })
  items!: MobileNotificationItemDto[];
  @ApiProperty({ type: String, nullable: true })
  next_cursor!: string | null;
  @ApiProperty({ example: 3 })
  unread!: number;
}

export class MarkReadResultDto {
  @ApiProperty({ example: '11672' })
  id!: string;
  @ApiProperty({ example: true })
  read!: boolean;
}

export class MarkAllReadResultDto {
  @ApiProperty({ example: true })
  read!: boolean;
}

class UnreadCountItemDto {
  @ApiProperty({ example: '501' })
  user_id!: string;
  @ApiProperty({ example: 5 })
  unread!: number;
}

export class UnreadCountsResultDto {
  @ApiProperty({ type: [UnreadCountItemDto] })
  items!: UnreadCountItemDto[];
}

export class MobileNotificationErrorDto {
  @ApiProperty({ example: 404 })
  statusCode!: number;
  @ApiProperty({ example: 'Notification #999 not found' })
  message!: string;
  @ApiProperty({ type: Object, nullable: true, example: null })
  data!: null;
  @ApiProperty({
    enum: [
      'VALIDATION_ERROR',
      'NOTIFICATION_NOT_FOUND',
      'RATE_LIMITED',
      'UNREAD_COUNT_UNAVAILABLE',
    ],
  })
  code!: string;
}
