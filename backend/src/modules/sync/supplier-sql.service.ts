import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as sql from 'mssql';

/**
 * SQL Server pool for Supplier_Bateco (identity).
 * Same machine as Bravo ERP — falls back to SQLSERVER_* for host/port/user/password
 * when SUPPLIER_SQLSERVER_* is omitted; only DATABASE must differ.
 */
@Injectable()
export class SupplierSqlService implements OnModuleDestroy {
  private pool: sql.ConnectionPool | null = null;
  private connecting: Promise<sql.ConnectionPool> | null = null;

  constructor(private config: ConfigService) {}

  private conf(supplierKey: string, bravoKey: string, fallback?: string) {
    return (
      this.config.get<string>(supplierKey)?.trim() ||
      this.config.get<string>(bravoKey)?.trim() ||
      fallback ||
      ''
    );
  }

  isConfigured(): boolean {
    const host = this.conf('SUPPLIER_SQLSERVER_HOST', 'SQLSERVER_HOST');
    const user = this.conf('SUPPLIER_SQLSERVER_USER', 'SQLSERVER_USER');
    const database =
      this.config.get<string>('SUPPLIER_SQLSERVER_DATABASE')?.trim() ||
      'Supplier_Bateco';
    return Boolean(host && user && database);
  }

  async getPool(): Promise<sql.ConnectionPool> {
    if (this.pool?.connected) {
      return this.pool;
    }

    if (this.connecting) {
      return this.connecting;
    }

    if (!this.isConfigured()) {
      throw new Error(
        'Supplier SQL chưa cấu hình (SUPPLIER_SQLSERVER_* hoặc SQLSERVER_* + DATABASE)',
      );
    }

    const encrypt =
      (
        this.config.get<string>('SUPPLIER_SQLSERVER_ENCRYPT') ||
        this.config.get<string>('SQLSERVER_ENCRYPT') ||
        'false'
      ) === 'true';
    const trustCert =
      (
        this.config.get<string>('SUPPLIER_SQLSERVER_TRUST_CERT') ||
        this.config.get<string>('SQLSERVER_TRUST_CERT') ||
        'false'
      ) === 'true';

    const pool = new sql.ConnectionPool({
      server: this.conf('SUPPLIER_SQLSERVER_HOST', 'SQLSERVER_HOST'),
      port: Number(
        this.conf('SUPPLIER_SQLSERVER_PORT', 'SQLSERVER_PORT', '1433'),
      ),
      database:
        this.config.get<string>('SUPPLIER_SQLSERVER_DATABASE')?.trim() ||
        'Supplier_Bateco',
      user: this.conf('SUPPLIER_SQLSERVER_USER', 'SQLSERVER_USER'),
      password: this.conf(
        'SUPPLIER_SQLSERVER_PASSWORD',
        'SQLSERVER_PASSWORD',
      ),
      connectionTimeout: Number(
        this.conf(
          'SUPPLIER_SQLSERVER_CONNECTION_TIMEOUT',
          'SQLSERVER_CONNECTION_TIMEOUT',
          '5000',
        ),
      ),
      requestTimeout: Number(
        this.conf(
          'SUPPLIER_SQLSERVER_REQUEST_TIMEOUT',
          'SQLSERVER_REQUEST_TIMEOUT',
          '10000',
        ),
      ),
      options: {
        encrypt,
        trustServerCertificate: trustCert,
      },
    });

    this.connecting = pool
      .connect()
      .then((connectedPool) => {
        this.pool = connectedPool;
        return connectedPool;
      })
      .catch((error) => {
        this.pool = null;
        void pool.close().catch(() => undefined);
        throw error;
      })
      .finally(() => {
        this.connecting = null;
      });

    return this.connecting;
  }

  async onModuleDestroy() {
    await this.pool?.close();
  }
}
