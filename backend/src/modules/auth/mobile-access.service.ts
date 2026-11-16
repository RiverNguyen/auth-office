import { createHash, randomBytes } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import * as sql from 'mssql';
import type { JwtPayload } from '../../core/strategies/jwt.strategy';
import { SupplierSqlService } from '../sync/supplier-sql.service';
import { AuthService } from './auth.service';
import { MobileAuthException } from './mobile-access.error';
import {
  hasBofficeAbilities,
  hashMobileAccessToken,
  isBlockedMobileAuthPath,
  isPast,
  rewriteMobileUrl,
  singleFlight,
} from './mobile-access.util';

type MobileSessionRow = {
  id: number;
  userId: number;
  revokedAt: Date | null;
  accessExpiresAt: Date | null;
};

type UserRow = {
  id: number;
  username: string;
  email: string | null;
  fullName: string | null;
  phone: string | null;
  type: string | null;
  status: string;
  mustChangePassword: boolean;
  canLoginBoffice: boolean;
};

type DownstreamRow = {
  id: number;
  accessTokenId: number;
  expiresAt: Date | null;
};

type PatRow = {
  id: number;
  abilities: unknown;
  expiresAt: Date | null;
};

@Injectable()
export class MobileAccessService {
  private readonly logger = new Logger(MobileAccessService.name);
  private bofficeAppId: number | null = null;
  private readonly refreshFlights = new Map<string, Promise<void>>();

  constructor(
    private readonly config: ConfigService,
    private readonly supplierSql: SupplierSqlService,
    private readonly auth: AuthService,
  ) {}

  async handle(req: Request, res: Response, next: NextFunction): Promise<void> {
    const rewritten = rewriteMobileUrl(req.originalUrl || req.url);
    if (!rewritten) {
      next();
      return;
    }
    if (isBlockedMobileAuthPath(rewritten.path)) {
      res.status(404).json({
        error: `Cannot ${req.method} ${rewritten.path.replace('/api/v1', '/api/mobile/v1')}`,
        code: 'MOBILE_AUTH_GATEWAY_ONLY',
      });
      return;
    }

    const header = String(req.headers.authorization ?? '');
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    try {
      req.user = await this.resolveUser(token);
      (req as Request & { mobileAdapted?: boolean }).mobileAdapted = true;
      const url = `${rewritten.path}${rewritten.search}`;
      req.url = url;
      req.originalUrl = url;
      next();
    } catch (error) {
      if (error instanceof MobileAuthException) {
        const body = error.getResponse() as { code: string; error: string };
        res.status(error.getStatus()).json({
          error: body.error,
          code: body.code,
        });
        return;
      }
      next(error);
    }
  }

  async resolveUser(token: string): Promise<JwtPayload> {
    if (!token) throw new MobileAuthException('MOBILE_TOKEN_MISSING');
    const key = this.config.get<string>('MOBILE_AUTH_HASH_KEY')?.trim();
    if (!key || !this.supplierSql.isConfigured()) {
      throw new MobileAuthException('MOBILE_APP_SESSION_UNAVAILABLE');
    }

    let session: MobileSessionRow | null;
    try {
      session = await this.findSession(hashMobileAccessToken(token, key));
    } catch (error) {
      if (error instanceof MobileAuthException) throw error;
      this.logger.warn('mobile auth lookup failed');
      throw new MobileAuthException('MOBILE_APP_SESSION_UNAVAILABLE');
    }
    if (!session) throw new MobileAuthException('MOBILE_TOKEN_INVALID');
    if (session.revokedAt) throw new MobileAuthException('MOBILE_SESSION_REVOKED');
    if (isPast(session.accessExpiresAt)) {
      throw new MobileAuthException('MOBILE_TOKEN_EXPIRED');
    }

    const account = await this.findUser(session.userId);
    if (!account || account.status !== 'active') {
      throw new MobileAuthException('MOBILE_TOKEN_INVALID');
    }
    if (!account.canLoginBoffice) {
      throw new MobileAuthException('MOBILE_APP_NOT_ALLOWED');
    }
    if (account.mustChangePassword) {
      throw new MobileAuthException('PASSWORD_CHANGE_REQUIRED');
    }

    const appId = await this.getBofficeAppId();
    let downstream = await this.findDownstream(session.id, appId);
    if (!downstream) throw new MobileAuthException('MOBILE_APP_SESSION_UNAVAILABLE');
    let pat = await this.findPat(downstream.accessTokenId);
    if (!pat || !hasBofficeAbilities(pat.abilities)) {
      throw new MobileAuthException('TOKEN_APP_MISMATCH');
    }
    if (isPast(pat.expiresAt) || isPast(downstream.expiresAt)) {
      await this.refreshUnderLock(session.id, appId);
      downstream = await this.findDownstream(session.id, appId);
      pat = downstream ? await this.findPat(downstream.accessTokenId) : null;
      if (!downstream || !pat || isPast(pat.expiresAt) || isPast(downstream.expiresAt)) {
        throw new MobileAuthException('MOBILE_APP_SESSION_UNAVAILABLE');
      }
      if (!hasBofficeAbilities(pat.abilities)) {
        throw new MobileAuthException('TOKEN_APP_MISMATCH');
      }
    }

    return this.auth.establishSession({
      id: account.id,
      username: account.username,
      email: account.email,
      type: account.type,
      status: account.status,
      must_change_password: false,
      profile: {
        fullName: account.fullName,
        phone: account.phone,
        email: account.email,
      },
    });
  }

  private async refreshUnderLock(sessionId: number, appId: number): Promise<void> {
    const key = `${sessionId}:${appId}`;
    await singleFlight(this.refreshFlights, key, () =>
      this.refreshOnce(sessionId, appId),
    );
  }

  private async refreshOnce(sessionId: number, appId: number): Promise<void> {
    const pool = await this.supplierSql.getPool();
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
      const locked = await this.lockDownstream(tx, sessionId, appId);
      if (!locked) throw new MobileAuthException('MOBILE_APP_SESSION_UNAVAILABLE');
      const current = await this.findDownstream(sessionId, appId, tx);
      const pat = current ? await this.findPat(current.accessTokenId, tx) : null;
      // Downstream refresh hết hạn/thiếu → Gateway phải cấp lại (RN gọi /apps/boffice/retry).
      if (!current || !pat || isPast(current.expiresAt)) {
        throw new MobileAuthException('MOBILE_APP_SESSION_UNAVAILABLE');
      }
      if (!hasBofficeAbilities(pat.abilities)) {
        throw new MobileAuthException('TOKEN_APP_MISMATCH');
      }
      // Request khác đã rotate trong lúc chờ lock thì dùng luôn PAT đó.
      if (isPast(pat.expiresAt)) await this.rotatePat(tx, current.id, pat.id);
      await tx.commit();
    } catch (error) {
      await tx.rollback().catch(() => undefined);
      if (error instanceof MobileAuthException) throw error;
      this.logger.warn('downstream PAT refresh failed');
      throw new MobileAuthException('MOBILE_APP_SESSION_UNAVAILABLE');
    }
  }

  /**
   * Cấp PAT mới cho cùng dòng refresh_tokens (không đổi family, không gọi /refresh vì chỉ có hash).
   * Sanctum chỉ lưu sha256(plaintext); B-Office không dùng plaintext nên không cần giữ.
   * Giữ nguyên TTL của PAT cũ, dùng GETDATE() để cùng múi giờ với Gateway.
   */
  private async rotatePat(
    tx: sql.Transaction,
    refreshId: number,
    oldPatId: number,
  ): Promise<void> {
    const tokenHash = createHash('sha256')
      .update(randomBytes(40).toString('hex'))
      .digest('hex');
    const inserted = await this.query(
      `
        INSERT INTO dbo.personal_access_tokens
          (tokenable_type, tokenable_id, name, token, abilities, expires_at, created_at, updated_at)
        OUTPUT INSERTED.id
        SELECT tokenable_type, tokenable_id, name, @token, abilities,
          DATEADD(second, DATEDIFF(second, created_at, expires_at), GETDATE()),
          GETDATE(), GETDATE()
        FROM dbo.personal_access_tokens
        WHERE id = @oldId
      `,
      (request) => {
        request.input('token', sql.NVarChar(64), tokenHash);
        request.input('oldId', sql.BigInt, oldPatId);
      },
      tx,
    );
    const newPatId = Number(inserted[0]?.id);
    if (!Number.isInteger(newPatId) || newPatId <= 0) {
      throw new MobileAuthException('MOBILE_APP_SESSION_UNAVAILABLE');
    }
    await this.query(
      `
        UPDATE dbo.refresh_tokens
        SET access_token_id = @newId, last_used_at = GETDATE(), updated_at = GETDATE()
        WHERE id = @refreshId;
        DELETE FROM dbo.personal_access_tokens WHERE id = @oldId;
      `,
      (request) => {
        request.input('newId', sql.BigInt, newPatId);
        request.input('refreshId', sql.BigInt, refreshId);
        request.input('oldId', sql.BigInt, oldPatId);
      },
      tx,
    );
  }

  private async lockDownstream(
    tx: sql.Transaction,
    sessionId: number,
    appId: number,
  ): Promise<boolean> {
    const request = new sql.Request(tx);
    request.input('resource', sql.NVarChar(255), `boffice-pat:${sessionId}:${appId}`);
    const result = await request.query(`
      DECLARE @result int;
      EXEC @result = sp_getapplock
        @Resource = @resource,
        @LockMode = 'Exclusive',
        @LockOwner = 'Transaction',
        @LockTimeout = 8000;
      SELECT @result AS result;
    `);
    return Number(result.recordset?.[0]?.result) >= 0;
  }

  private async findSession(hash: string): Promise<MobileSessionRow | null> {
    const result = await this.query(
      `
        SELECT TOP 1
          id,
          user_id AS userId,
          revoked_at AS revokedAt,
          access_expires_at AS accessExpiresAt
        FROM dbo.mobile_sessions
        WHERE access_token_hash = @hash
      `,
      (request) => request.input('hash', sql.NVarChar(64), hash),
    );
    const row = result[0];
    if (!row) return null;
    return {
      id: Number(row.id),
      userId: Number(row.userId),
      revokedAt: (row.revokedAt as Date | null) ?? null,
      accessExpiresAt: (row.accessExpiresAt as Date | null) ?? null,
    };
  }

  private async findUser(userId: number): Promise<UserRow | null> {
    const result = await this.query(
      `
        SELECT TOP 1
          u.id,
          u.username,
          u.type,
          u.must_change_password AS mustChangePassword,
          u.can_login_boffice AS canLoginBoffice,
          p.email AS email,
          p.tel AS phone,
          COALESCE(
            NULLIF(LTRIM(RTRIM(p.name)), ''),
            NULLIF(LTRIM(RTRIM(p.name2)), ''),
            u.username
          ) AS fullName,
          CASE
            WHEN p.is_active IS NULL OR p.is_active = 1 THEN 'active'
            ELSE 'inactive'
          END AS status
        FROM dbo.users u
        LEFT JOIN dbo.profiles p ON p.user_id = u.id
        WHERE u.id = @id
      `,
      (request) => request.input('id', sql.BigInt, userId),
    );
    const row = result[0];
    if (!row || row.username == null) return null;
    return {
      id: Number(row.id),
      username: String(row.username),
      email: row.email == null ? null : String(row.email),
      fullName: row.fullName == null ? null : String(row.fullName),
      phone: row.phone == null ? null : String(row.phone),
      type: row.type == null ? null : String(row.type),
      status: String(row.status),
      mustChangePassword: row.mustChangePassword === true || row.mustChangePassword === 1,
      canLoginBoffice: row.canLoginBoffice === true || row.canLoginBoffice === 1,
    };
  }

  private async getBofficeAppId(): Promise<number> {
    if (this.bofficeAppId) return this.bofficeAppId;
    const result = await this.query(
      `
        SELECT TOP 1 id
        FROM dbo.sso_applications
        WHERE code = @code
      `,
      (request) => request.input('code', sql.NVarChar(50), 'boffice'),
    );
    const id = Number(result[0]?.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new MobileAuthException('MOBILE_APP_SESSION_UNAVAILABLE');
    }
    this.bofficeAppId = id;
    return id;
  }

  private async findDownstream(
    sessionId: number,
    appId: number,
    tx?: sql.Transaction,
  ): Promise<DownstreamRow | null> {
    const rows = await this.query(
      `
        SELECT TOP 1
          id,
          access_token_id AS accessTokenId,
          expires_at AS expiresAt
        FROM dbo.refresh_tokens
        WHERE mobile_session_id = @sessionId
          AND application_id = @appId
          AND revoked_at IS NULL
      `,
      (request) => {
        request.input('sessionId', sql.BigInt, sessionId);
        request.input('appId', sql.BigInt, appId);
      },
      tx,
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: Number(row.id),
      accessTokenId: Number(row.accessTokenId),
      expiresAt: (row.expiresAt as Date | null) ?? null,
    };
  }

  private async findPat(
    patId: number,
    tx?: sql.Transaction,
  ): Promise<PatRow | null> {
    if (!Number.isInteger(patId) || patId <= 0) return null;
    const result = await this.query(
      `
        SELECT TOP 1 id, abilities, expires_at AS expiresAt
        FROM dbo.personal_access_tokens
        WHERE id = @id
      `,
      (request) => request.input('id', sql.BigInt, patId),
      tx,
    );
    const row = result[0];
    if (!row) return null;
    return {
      id: Number(row.id),
      abilities: row.abilities,
      expiresAt: (row.expiresAt as Date | null) ?? null,
    };
  }

  private async query(
    text: string,
    bind: (request: sql.Request) => void,
    tx?: sql.Transaction,
  ): Promise<Array<Record<string, unknown>>> {
    try {
      const request = tx
        ? new sql.Request(tx)
        : (await this.supplierSql.getPool()).request();
      bind(request);
      const result = await request.query(text);
      return (result.recordset ?? []) as Array<Record<string, unknown>>;
    } catch (error) {
      if (error instanceof MobileAuthException) throw error;
      this.logger.warn('mobile auth lookup failed');
      throw new MobileAuthException('MOBILE_APP_SESSION_UNAVAILABLE');
    }
  }
}
