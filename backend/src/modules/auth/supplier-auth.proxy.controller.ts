import { All, Controller, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { Public } from '../../core/decorators/public.decorator';

/**
 * Browser calls this same-origin proxy. The Nest BFF reads HttpOnly cookies
 * and attaches Bearer when calling the Laravel Auth API.
 */
@ApiExcludeController()
@Public()
@Controller('supplier-proxy')
export class SupplierAuthProxyController {
  constructor(private authService: AuthService) {}

  @All('{*path}')
  proxy(@Req() req: Request, @Res() res: Response) {
    return this.authService.proxySupplierAuth(req, res);
  }
}
