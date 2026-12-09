import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream } from 'fs';
import * as net from 'net';
import type { Readable } from 'stream';

const CHUNK = 64 * 1024;
const SCAN_TIMEOUT_MS = 120_000;

/** Parse phản hồi clamd INSTREAM (`stream: OK` / `stream: Name FOUND`). */
export function parseClamdReply(reply: string): 'ok' | string {
  const text = reply.replace(/\0/g, '').trim();
  if (/OK$/i.test(text) || /\bOK\b/i.test(text)) return 'ok';
  const found = text.match(/:\s*(.+?)\s+FOUND$/i);
  if (found) return found[1].trim();
  if (/FOUND/i.test(text)) return text;
  throw new Error(text || 'clamd empty reply');
}

@Injectable()
export class VirusScanService {
  private readonly logger = new Logger(VirusScanService.name);
  private readonly enabled: boolean;
  private readonly host: string;
  private readonly port: number;

  constructor(config: ConfigService) {
    this.enabled = String(config.get('CLAMAV_ENABLED') ?? 'false') === 'true';
    this.host = config.get<string>('CLAMAV_HOST') || 'clamav';
    this.port = Number(config.get('CLAMAV_PORT')) || 3310;
  }

  async scanBuffer(buf: Buffer, label = 'upload') {
    if (!this.enabled) return;
    if (!buf?.length) return;
    await this.instream((write) => {
      write(buf);
    }, label);
  }

  async scanStream(stream: Readable, label = 'upload') {
    if (!this.enabled) return;
    await this.instream(async (write) => {
      for await (const chunk of stream) {
        write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
    }, label);
  }

  async scanFile(path: string, label = 'upload') {
    if (!this.enabled) return;
    await this.scanStream(createReadStream(path), label);
  }

  private async instream(
    feed: (write: (chunk: Buffer) => void) => void | Promise<void>,
    label: string,
  ) {
    let reply = '';
    try {
      reply = await new Promise<string>((resolve, reject) => {
        const socket = net.createConnection(
          { host: this.host, port: this.port },
          () => {
            socket.write(Buffer.from('zINSTREAM\0'));
            const write = (chunk: Buffer) => {
              for (let i = 0; i < chunk.length; i += CHUNK) {
                const part = chunk.subarray(i, Math.min(i + CHUNK, chunk.length));
                const size = Buffer.alloc(4);
                size.writeUInt32BE(part.length, 0);
                socket.write(size);
                socket.write(part);
              }
            };
            Promise.resolve(feed(write))
              .then(() => {
                const end = Buffer.alloc(4);
                end.writeUInt32BE(0, 0);
                socket.write(end);
              })
              .catch(reject);
          },
        );

        const timer = setTimeout(() => {
          socket.destroy();
          reject(new Error('clamd timeout'));
        }, SCAN_TIMEOUT_MS);

        let data = '';
        socket.setTimeout(SCAN_TIMEOUT_MS);
        socket.on('data', (d) => {
          data += d.toString('utf8');
        });
        socket.on('end', () => {
          clearTimeout(timer);
          resolve(data);
        });
        socket.on('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
        socket.on('timeout', () => {
          socket.destroy();
          reject(new Error('clamd timeout'));
        });
      });
    } catch (error) {
      this.logger.error(
        `ClamAV unreachable (${label}): ${(error as Error).message}`,
      );
      throw new ServiceUnavailableException(
        'Không kiểm tra được virus. Thử lại sau.',
      );
    }

    let result: 'ok' | string;
    try {
      result = parseClamdReply(reply);
    } catch (error) {
      this.logger.error(`ClamAV bad reply (${label}): ${reply}`);
      throw new ServiceUnavailableException(
        'Không kiểm tra được virus. Thử lại sau.',
      );
    }

    if (result !== 'ok') {
      this.logger.warn(`ClamAV FOUND (${label}): ${result}`);
      throw new BadRequestException(
        `File chứa mã độc (${result}), không được phép upload`,
      );
    }
  }
}
