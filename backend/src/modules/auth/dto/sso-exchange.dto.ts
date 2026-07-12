import { IsNotEmpty, IsString, Matches } from 'class-validator';

export class SsoExchangeDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-fA-F0-9]{64}$/, {
    message: 'Mã đăng nhập SSO không hợp lệ',
  })
  code: string;
}
