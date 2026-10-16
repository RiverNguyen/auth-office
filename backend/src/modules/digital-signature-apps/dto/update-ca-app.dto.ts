import { PartialType } from '@nestjs/swagger';
import { CreateDigitalSignatureAppDto } from './create-ca-app.dto';

export class UpdateDigitalSignatureAppDto extends PartialType(
  CreateDigitalSignatureAppDto,
) {}
