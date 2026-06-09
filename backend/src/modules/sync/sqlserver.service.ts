import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as sql from 'mssql';

@Injectable()
export class SqlServerService implements OnModuleDestroy {
  private pool: sql.ConnectionPool | null = null;
  private connecting: Promise<sql.ConnectionPool> | null = null;

  constructor(private config: ConfigService) {}

  async getPool(): Promise<sql.ConnectionPool> {
    if (this.pool?.connected) {
      return this.pool;
    }

    if (this.connecting) {
      return this.connecting;
    }

    const pool = new sql.ConnectionPool({
      server: this.config.get<string>('SQLSERVER_HOST') ?? '',
      port: Number(this.config.get('SQLSERVER_PORT', 1433)),
      database: this.config.get<string>('SQLSERVER_DATABASE') ?? '',
      user: this.config.get<string>('SQLSERVER_USER') ?? '',
      password: this.config.get<string>('SQLSERVER_PASSWORD') ?? '',
      connectionTimeout: Number(
        this.config.get('SQLSERVER_CONNECTION_TIMEOUT', 5000),
      ),
      requestTimeout: Number(
        this.config.get('SQLSERVER_REQUEST_TIMEOUT', 10000),
      ),
      options: {
        encrypt: this.config.get('SQLSERVER_ENCRYPT') === 'true',
        trustServerCertificate:
          this.config.get('SQLSERVER_TRUST_CERT') === 'true',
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

  async query<T = any>(q: string): Promise<T[]> {
    const pool = await this.getPool();
    const result = await pool.request().query(q);
    return result.recordset;
  }

  async onModuleDestroy() {
    await this.pool?.close();
  }
}
