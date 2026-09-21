import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { BOFFICE_SESSION_COOKIE, readCookie } from '../../modules/auth/sso-cookies';

export interface JwtPayload {
  sub: string;
  username: string;
  branchId: number | null;
  roleCode: string;
  roleId?: number | null;
  fullName: string;
  email?: string | null;
  phone?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
  roleName?: string | null;
  roles?: string[];
  permissions?: string[];
  supplierUserId?: number | string;
  userType?: string | null;
  status?: string | null;
  departmentName?: string | null;
  positionName?: string | null;
  mustChangePassword?: boolean;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (req: { headers?: { cookie?: string } }) =>
          readCookie(req, BOFFICE_SESSION_COOKIE),
      ]),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET')!,
    });
  }

  async validate(payload: JwtPayload): Promise<JwtPayload> {
    return payload;
  }
}
