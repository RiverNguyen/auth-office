import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController, SsoCallbackController } from './auth.controller';
import { AuthService } from './auth.service';
import { MobileAccessService } from './mobile-access.service';
import { MailerModule } from '../mailer/mailer.module';
import { JwtStrategy } from '../../core/strategies/jwt.strategy';
import { PrismaModule } from '../../prisma/prisma.module';
import { SystemLogModule } from '../system-log/system-log.module';
import { SyncModule } from '../sync/sync.module';

@Global()
@Module({
  imports: [
    PrismaModule,
    SystemLogModule,
    MailerModule,
    SyncModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: config.get('JWT_EXPIRES_IN', '8h'),
        },
      }),
    }),
  ],
  controllers: [AuthController, SsoCallbackController],
  providers: [AuthService, JwtStrategy, MobileAccessService],
  exports: [AuthService, JwtModule, PassportModule, JwtStrategy, MobileAccessService],
})
export class AuthModule {}
