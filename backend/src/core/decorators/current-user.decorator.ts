import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface JwtUser {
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

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): JwtUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
