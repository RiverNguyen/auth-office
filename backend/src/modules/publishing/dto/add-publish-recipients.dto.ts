import { IsArray, IsString, ArrayMinSize } from 'class-validator';

export class AddPublishRecipientsDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  usernames!: string[];
}
