import { PartialType } from '@nestjs/mapped-types';
import { CreateDigitalSignatureAppDto } from './create-ca-app.dto';

export class UpdateDigitalSignatureAppDto extends PartialType(
  CreateDigitalSignatureAppDto,
) {}
