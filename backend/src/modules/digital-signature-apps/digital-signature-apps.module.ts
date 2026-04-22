import { Module } from '@nestjs/common';
import { DigitalSignatureAppsService } from './digital-signature-apps.service';
import { DigitalSignatureAppsController } from './digital-signature-apps.controller';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [DigitalSignatureAppsController],
  providers: [DigitalSignatureAppsService],
  exports: [DigitalSignatureAppsService],
})
export class DigitalSignatureAppsModule {}
