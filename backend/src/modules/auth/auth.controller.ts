import { Body, Controller, Get, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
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

@ApiTags('Auth')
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
  ssoExchange(@Body() dto: SsoExchangeDto) {
    return this.authService.ssoExchange(dto);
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
