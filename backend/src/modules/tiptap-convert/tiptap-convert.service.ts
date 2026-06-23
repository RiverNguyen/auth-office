import { createHmac } from 'crypto';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

type TiptapConvertResponse = {
  data?: {
    content?: unknown;
    cssStyles?: unknown;
    [key: string]: unknown;
  };
  logs?: unknown;
  [key: string]: unknown;
};

function base64Url(value: string | Buffer): string {
  return Buffer.from(value)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

@Injectable()
export class TiptapConvertService {
  constructor(private readonly config: ConfigService) {}

  private createConvertJwt(): string {
    const secret = this.config.get<string>('TIPTAP_CONVERT_SECRET');
    if (!secret) {
      throw new BadRequestException('Chưa cấu hình TIPTAP_CONVERT_SECRET');
    }

    const now = Math.floor(Date.now() / 1000);
    const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = base64Url(
      JSON.stringify({ iat: now, exp: now + 10 * 60 }),
    );
    const signature = createHmac('sha256', secret)
      .update(`${header}.${payload}`)
      .digest();

    return `${header}.${payload}.${base64Url(signature)}`;
  }

  getClientImportConfig() {
    const appId = this.config.get<string>('TIPTAP_CONVERT_APP_ID');
    if (!appId) {
      throw new BadRequestException('Chưa cấu hình TIPTAP_CONVERT_APP_ID');
    }

    return {
      appId,
      token: this.createConvertJwt(),
    };
  }

  async importDocx(file: any) {
    if (!file?.buffer) {
      throw new BadRequestException('Vui lòng tải lên file .docx');
    }

    const appId = this.config.get<string>('TIPTAP_CONVERT_APP_ID');
    if (!appId) {
      throw new BadRequestException('Chưa cấu hình TIPTAP_CONVERT_APP_ID');
    }

    const form = new FormData();
    form.append(
      'file',
      new Blob([file.buffer], {
        type:
          file.mimetype ||
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }),
      file.originalname || 'document.docx',
    );
    form.append('extractCssStyles', 'true');
    form.append('verbose', '3');

    const response = await fetch('https://api.tiptap.dev/v2/convert/import/docx', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.createConvertJwt()}`,
        'X-App-Id': appId,
      },
      body: form,
      signal: AbortSignal.timeout(40000),
    });

    const text = await response.text();
    let json: TiptapConvertResponse | undefined;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined;
    }

    if (!response.ok) {
      throw new BadRequestException(
        (json as any)?.message || text || 'Không import được DOCX bằng Tiptap Convert',
      );
    }

    return {
      content: json?.data?.content,
      cssStyles: json?.data?.cssStyles,
      headersFooters: {
        header: json?.data?.header ?? null,
        footer: json?.data?.footer ?? null,
        headerFirstPage: json?.data?.headerFirstPage ?? null,
        footerFirstPage: json?.data?.footerFirstPage ?? null,
        headerOdd: json?.data?.headerOdd ?? null,
        footerOdd: json?.data?.footerOdd ?? null,
        headerEven: json?.data?.headerEven ?? null,
        footerEven: json?.data?.footerEven ?? null,
      },
      logs: json?.logs,
    };
  }
}
