import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';

function run(
  meta: { roles?: string[]; permissions?: string[] },
  roleCode: string,
) {
  const reflector = {
    getAllAndOverride: (key: string) =>
      key === ROLES_KEY
        ? meta.roles
        : key === PERMISSIONS_KEY
          ? meta.permissions
          : undefined,
  } as unknown as Reflector;
  const ctx = {
    getHandler: () => null,
    getClass: () => null,
    switchToHttp: () => ({ getRequest: () => ({ user: { roleCode } }) }),
  } as any;
  return new RolesGuard(reflector).canActivate(ctx);
}

describe('RolesGuard', () => {
  it('không khai báo vai trò → cho qua', () => {
    expect(run({}, 'ROLE_EMPLOYEE')).toBe(true);
  });

  it('chỉ khai báo vai trò → sai vai trò bị chặn', () => {
    expect(() => run({ roles: ['ROLE_ADMIN'] }, 'ROLE_DIRECTOR')).toThrow(
      ForbiddenException,
    );
  });

  it('chỉ khai báo vai trò → đúng vai trò cho qua', () => {
    expect(run({ roles: ['ROLE_ADMIN'] }, 'ROLE_ADMIN')).toBe(true);
  });

  it('khai báo cả quyền → bỏ qua vai trò, để PermissionsGuard quyết định', () => {
    expect(
      run(
        { roles: ['ROLE_ADMIN'], permissions: ['USER_VIEW'] },
        'ROLE_DIRECTOR',
      ),
    ).toBe(true);
  });
});
