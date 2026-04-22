import {
  IsString,
  IsOptional,
  IsBoolean,
  IsObject,
  IsNotEmpty,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateDigitalSignatureAppDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  @Matches(/^[A-Z0-9_]+$/, {
    message: 'Code chỉ gồm chữ in hoa, số và dấu gạch dưới',
  })
  code: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  label: string;

  @IsString()
  @IsNotEmpty()
  urlTemplate: string;

  @IsObject()
  @IsOptional()
  apiConfig?: any;

  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;

  @IsBoolean()
  @IsOptional()
  isEnabled?: boolean;
}
