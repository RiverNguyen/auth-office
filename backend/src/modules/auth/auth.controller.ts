import { Body, Controller, Get, Post, Put, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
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

@ApiTags('Xác thực')
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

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
  @Post('sso/exchange')
  @ApiOperation({
    summary: 'Đổi mã SSO Supplier thành phiên đăng nhập B-Office',
  })
  async ssoExchange(@Body() dto: SsoExchangeDto) {
    const result = await this.authService.ssoExchange(dto);
    // Refresh chỉ được đặt bằng cookie HttpOnly ở GET /sso/callback.
    const { supplier_refresh_token: omittedRefresh, ...data } = result.data;
    void omittedRefresh;
    return { ...result, data };
  }

  @ApiBearerAuth()
  @Get('session')
  @ApiOperation({ summary: 'Phiên hiện tại từ access_token Auth' })
  session(@CurrentUser() user: JwtUser) {
    return { message: 'Lấy phiên thành công', data: user };
  }

  @ApiBearerAuth()
  @Get('session-tokens')
  @ApiOperation({
    summary: 'Access token của phiên hiện tại',
    description:
      'Chỉ trả access token. Refresh token nằm trong cookie HttpOnly và không được đọc qua API này.',
  })
  sessionTokens(@Req() req: Request) {
    return {
      message: 'Lấy token phiên thành công',
      data: this.authService.readSessionTokens(req),
    };
  }

  /** Gia hạn access token. Refresh đọc từ cookie HttpOnly, không nhận từ body. */
  @Public()
  @Post('refresh')
  @ApiCookieAuth('cookie')
  @ApiOperation({
    summary: 'Gia hạn access token (refresh từ cookie HttpOnly)',
    description:
      'Đọc cookie `refresh_token` (HttpOnly, SameSite). Không nhận refresh token trong body hay query.',
  })
  refreshSupplierSession(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.authService.refreshSupplierSession(req, res);
  }

  /** Xóa cookie phiên trên origin app (kể cả refresh HttpOnly). */
  @Public()
  @Post('session/clear')
  @ApiOperation({ summary: 'Xóa cookie phiên (kể cả refresh HttpOnly)' })
  clearSession(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.authService.clearAuthCookies(res, req);
    return { message: 'Đã xóa phiên', data: null };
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
}

/** GET /sso/callback — ngoài prefix /api/v1, đúng URL Gateway đã đăng ký. */
@ApiTags('Xác thực')
@Controller()
export class SsoCallbackController {
  constructor(private authService: AuthService) {}

  @Public()
  @Get('sso/callback')
  @ApiOperation({
    summary: 'Đổi one-time code SSO và đặt cookie phiên',
    description:
      'Đổi code → Set-Cookie phiên → redirect dashboard. Fail → trang login Gateway `?error=sso_failed`.',
  })
  @ApiQuery({
    name: 'code',
    required: true,
    description: 'One-time SSO code từ Gateway (64 hex)',
    example: 'a'.repeat(64),
  })
  @ApiQuery({
    name: 'redirect',
    required: false,
    description: 'Path tương đối sau login (vd. /dashboard)',
  })
  @ApiResponse({
    status: 302,
    description: 'Redirect tới dashboard hoặc trang login Gateway khi lỗi',
  })
  callback(@Req() req: Request, @Res() res: Response) {
    return this.authService.handleBrowserSsoCallback(req, res);
  }
}
