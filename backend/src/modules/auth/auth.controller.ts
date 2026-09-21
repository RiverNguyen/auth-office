import {
  Body,
  Controller,
  Get,
  Post,
  Put,
  Query,
  Req,
  Res,
  UnauthorizedException,
  HttpException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { SsoExchangeDto } from './dto/sso-exchange.dto';
import { SyncSupplierOrgDto } from './dto/sync-supplier-org.dto';
import { Public } from '../../core/decorators/public.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import {
  BOFFICE_ACCESS_COOKIE,
  BOFFICE_REFRESH_COOKIE,
  BOFFICE_SESSION_COOKIE,
  clearBofficeSessionCookies,
  cookiesFromExchange,
  readCookie,
  setBofficeSessionCookies,
} from './sso-cookies';
import { JwtService } from '@nestjs/jwt';
import type { JwtPayload } from '../../core/strategies/jwt.strategy';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private jwtService: JwtService,
  ) {}

  /**
   * Public endpoint — no JWT required.
   * Returns accessToken + user info on success.
   */
  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Đăng nhập — nhận JWT Token' })
  login(@Body() dto: LoginDto, @Req() req: any) {
    return this.authService.login(dto, req);
  }

  @Public()
  @Get('sso/callback')
  @ApiOperation({
    summary: 'SSO callback server-side — verify code, set HttpOnly cookies',
  })
  async ssoCallback(
    @Query('code') code: string | undefined,
    @Res() res: Response,
  ) {
    const frontend = this.authService.frontendUrl();
    const redirectError = (errorCode: string) => {
      const url = new URL('/sso/error', frontend);
      url.searchParams.set('error', errorCode);
      res.redirect(302, url.toString());
    };

    const normalized = String(code || '').trim();
    if (!/^[a-fA-F0-9]{64}$/.test(normalized)) {
      redirectError('SSO_CODE_INVALID');
      return;
    }

    try {
      const session = await this.authService.ssoExchange({
        code: normalized,
        device_label: 'B-Office Web',
      });
      const cookies = cookiesFromExchange(session.data);
      if (!cookies) {
        redirectError('SSO_CODE_INVALID');
        return;
      }
      setBofficeSessionCookies(res, cookies);
      res.redirect(302, `${frontend}/`);
    } catch (error) {
      const body =
        error instanceof HttpException ? error.getResponse() : undefined;
      const errorCode =
        body && typeof body === 'object' && 'errorCode' in body
          ? String((body as { errorCode?: string }).errorCode)
          : 'SSO_CODE_INVALID';
      redirectError(errorCode || 'SSO_CODE_INVALID');
    }
  }

  @Public()
  @Post('sso/exchange')
  @ApiOperation({
    summary: 'Đổi mã SSO — set HttpOnly cookie, không trả token cho browser',
  })
  async ssoExchange(
    @Body() dto: SsoExchangeDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = await this.authService.ssoExchange(dto);
    const cookies = cookiesFromExchange(session.data);
    if (cookies) setBofficeSessionCookies(res, cookies);
    return {
      message: session.message,
      data: { user: session.data.user },
    };
  }

  @Public()
  @Post('sso/refresh')
  @ApiOperation({ summary: 'Rotate refresh token và cấp lại session cookie' })
  async ssoRefresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refreshToken = readCookie(req, BOFFICE_REFRESH_COOKIE);
    if (!refreshToken) {
      clearBofficeSessionCookies(res);
      throw new UnauthorizedException('Phiên đăng nhập đã hết hạn');
    }
    const sessionCookie = readCookie(req, BOFFICE_SESSION_COOKIE);
    const officePayload = sessionCookie
      ? (this.jwtService.decode(sessionCookie) as JwtPayload | null)
      : null;
    try {
      const rotated = await this.authService.refreshSsoSession(
        refreshToken,
        officePayload,
      );
      setBofficeSessionCookies(res, rotated);
      return { message: 'Đã gia hạn phiên', data: { user: rotated.user } };
    } catch (error) {
      clearBofficeSessionCookies(res);
      throw error;
    }
  }

  /**
   * Top-level GET so the browser sends the hub session cookie (SameSite=Lax)
   * when the page host matches the hub. That cookie is what stores last_app.
   * Office cookies are not cleared here — a failed remember falls back to switch.
   */
  @Public()
  @Get('sso/remember-go')
  @ApiOperation({
    summary: 'Ghi nhớ phần mềm mới trên hub rồi chuyển sang redirect_url',
  })
  async rememberGo(
    @Query('app') app: string | undefined,
    @Query('return_origin') returnOrigin: string | undefined,
    @Query('probe') probe: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (probe === '1') {
      res.json({ ready: true });
      return;
    }

    const appCode = String(app || '').trim().toLowerCase();
    const fallback = () => {
      const origin =
        this.safeReturnOrigin(returnOrigin) || this.authService.frontendUrl();
      const url = new URL('/sso/leave', origin);
      if (appCode === 'portal' || appCode === 'supplier') {
        url.searchParams.set('app', appCode);
      }
      res.redirect(302, url.toString());
    };

    if (appCode !== 'portal' && appCode !== 'supplier') {
      fallback();
      return;
    }

    try {
      const remembered = await this.authService.rememberGatewayApp(
        req,
        appCode,
      );
      if (!remembered?.redirect_url) {
        fallback();
        return;
      }
      for (const cookie of remembered.setCookies) {
        res.append('Set-Cookie', cookie);
      }
      res.redirect(302, remembered.redirect_url);
    } catch {
      fallback();
    }
  }

  @Public()
  @Post('sso/switch')
  @ApiOperation({
    summary:
      'Chuyển hệ thống — cập nhật phần mềm đang nhớ trên gateway rồi xóa phiên B-Office',
  })
  async ssoSwitch(
    @Body() body: { app_code?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.switchSsoApp(
      req,
      String(body?.app_code || ''),
    );
    for (const cookie of result.setCookies) {
      res.append('Set-Cookie', cookie);
    }
    clearBofficeSessionCookies(res);
    return {
      data: { redirect_url: result.redirect_url, mode: result.mode },
    };
  }

  @Public()
  @Post('sso/logout')
  @ApiOperation({ summary: 'Xóa session cookie B-Office và thu hồi token SSO' })
  async ssoLogout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.authService.revokeSupplierAccess(
      readCookie(req, BOFFICE_ACCESS_COOKIE),
    );
    clearBofficeSessionCookies(res);
    return { message: 'Đã đăng xuất' };
  }

  @Public()
  @Get('session')
  @ApiOperation({ summary: 'Phiên hiện tại từ HttpOnly cookie — không trả token' })
  async session(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const sessionCookie = readCookie(req, BOFFICE_SESSION_COOKIE);
    if (sessionCookie) {
      try {
        const payload = this.jwtService.verify<JwtPayload>(sessionCookie);
        return {
          data: { user: this.authService.userFromOfficePayload(payload) },
        };
      } catch {
        /* access session expired — try refresh once */
      }
    }

    const refreshToken = readCookie(req, BOFFICE_REFRESH_COOKIE);
    if (!refreshToken) {
      throw new UnauthorizedException('Chưa đăng nhập');
    }
    const officePayload = sessionCookie
      ? (this.jwtService.decode(sessionCookie) as JwtPayload | null)
      : null;
    const rotated = await this.authService.refreshSsoSession(
      refreshToken,
      officePayload,
    );
    setBofficeSessionCookies(res, rotated);
    return { data: { user: rotated.user } };
  }

  @Public()
  @Post('forgot-password')
  @ApiOperation({ summary: 'Yêu cầu khôi phục mật khẩu (Quên mật khẩu)' })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Public()
  @Post('reset-password')
  @ApiOperation({ summary: 'Đặt lại mật khẩu mới bằng mã OTP' })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Public()
  @Post('verify-otp')
  @ApiOperation({ summary: 'Xác thực mã OTP trước khi đổi mật khẩu' })
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.authService.verifyOtp(dto);
  }

  @ApiBearerAuth()
  @Get('my-permissions')
  @ApiOperation({
    summary: 'Lấy danh sách permission codes của user đang đăng nhập',
  })
  getMyPermissions(@CurrentUser() user: JwtUser) {
    return this.authService.getMyPermissions(user);
  }

  @ApiBearerAuth()
  @Post('change-password')
  @ApiOperation({ summary: 'Đổi mật khẩu' })
  changePassword(@CurrentUser() user: JwtUser, @Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(user.sub, dto);
  }

  @ApiBearerAuth()
  @Post('sync-supplier-org')
  @ApiOperation({
    summary:
      'Đồng bộ phòng ban / chức danh từ Supplier profile → user_profile local',
  })
  syncSupplierOrg(
    @CurrentUser() user: JwtUser,
    @Body() dto: SyncSupplierOrgDto,
  ) {
    return this.authService.syncSupplierOrg(user, dto);
  }

  @ApiBearerAuth()
  @Get('profile')
  @ApiOperation({ summary: 'Lấy thông tin cá nhân (Me)' })
  getProfile(@CurrentUser() user: JwtUser) {
    return this.authService.getProfile(user);
  }

  @ApiBearerAuth()
  @Put('profile')
  @ApiOperation({ summary: 'Cập nhật thông tin cá nhân' })
  updateProfile(@CurrentUser() user: JwtUser, @Body() dto: UpdateProfileDto) {
    return this.authService.updateProfile(user, dto);
  }

  private safeReturnOrigin(value: string | undefined): string | null {
    if (!value) return null;
    let parsed: URL;
    try {
      parsed = new URL(value);
    } catch {
      return null;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    let frontendHost = '';
    try {
      frontendHost = new URL(this.authService.frontendUrl()).hostname;
    } catch {
      frontendHost = '';
    }
    if (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      (frontendHost && parsed.hostname === frontendHost)
    ) {
      return parsed.origin;
    }
    return null;
  }
}
