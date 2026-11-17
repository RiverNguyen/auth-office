import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CopyObjectCommand,
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Readable } from 'stream';

const PRESIGN_TTL_SECONDS = 15 * 60;

/** Object storage S3 (RustFS/MinIO/AWS S3/R2): đổi nhà cung cấp chỉ cần đổi biến môi trường S3_*. */
@Injectable()
export class FsStorageService implements OnModuleInit {
  private readonly logger = new Logger(FsStorageService.name);
  private readonly bucket: string;
  private readonly corsOrigins: string[];
  private readonly client: S3Client;
  // Chữ ký presigned gắn với host: backend gọi MinIO qua mạng nội bộ, trình duyệt cần host public
  private readonly presignClient: S3Client;
  // ONLYOFFICE chạy trong Docker, tải file qua host khác với trình duyệt (vd. http://host.docker.internal:9000)
  private readonly onlyOfficeClient: S3Client;

  constructor(config: ConfigService) {
    this.bucket = config.get<string>('S3_BUCKET') || 'eoffice-files';
    this.corsOrigins = (config.get<string>('S3_CORS_ORIGINS') || '*')
      .split(',')
      .map((o) => o.trim());
    const endpoint =
      config.get<string>('S3_ENDPOINT') || 'http://localhost:9000';
    const base = {
      region: config.get<string>('S3_REGION') || 'us-east-1',
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.get<string>('S3_ACCESS_KEY') || '',
        secretAccessKey: config.get<string>('S3_SECRET_KEY') || '',
      },
    };
    this.client = new S3Client({ ...base, endpoint });
    this.presignClient = new S3Client({
      ...base,
      endpoint: config.get<string>('S3_PUBLIC_ENDPOINT') || endpoint,
    });
    this.onlyOfficeClient = new S3Client({
      ...base,
      endpoint: config.get<string>('S3_ONLYOFFICE_ENDPOINT') || endpoint,
    });
  }

  private ready: Promise<void> | null = null;

  async onModuleInit() {
    await this.ensureBucket().catch((error: any) =>
      // Không chặn app khởi động khi storage chưa chạy; lần ghi đầu tiên sẽ thử lại
      this.logger.warn(
        `Không khởi tạo được bucket ${this.bucket}: ${error?.message ?? error}`,
      ),
    );
  }

  /** Tạo bucket + CORS một lần; lỗi thì lần gọi sau thử lại (storage có thể khởi động sau backend). */
  private ensureBucket() {
    this.ready ??= this.initBucket().catch((error) => {
      this.ready = null;
      throw error;
    });
    return this.ready;
  }

  private async initBucket() {
    await this.client
      .send(new HeadBucketCommand({ Bucket: this.bucket }))
      .catch(async () => {
        await this.client.send(
          new CreateBucketCommand({ Bucket: this.bucket }),
        );
        this.logger.log(`Đã tạo bucket ${this.bucket}`);
      });
    // Trình duyệt PUT/GET thẳng lên storage bằng presigned URL nên bucket cần CORS
    await this.client.send(
      new PutBucketCorsCommand({
        Bucket: this.bucket,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedOrigins: this.corsOrigins,
              AllowedMethods: ['GET', 'PUT'],
              AllowedHeaders: ['*'],
              ExposeHeaders: ['ETag'],
              MaxAgeSeconds: 3600,
            },
          ],
        },
      }),
    );
  }

  async put(key: string, body: Buffer, contentType?: string) {
    await this.ensureBucket();
    return this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async copy(fromKey: string, toKey: string) {
    await this.ensureBucket();
    return this.client.send(
      new CopyObjectCommand({
        Bucket: this.bucket,
        Key: toKey,
        CopySource: `${this.bucket}/${encodeURIComponent(fromKey)}`,
      }),
    );
  }

  async delete(key: string) {
    await this.client
      .send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }))
      .catch((error) =>
        this.logger.warn(
          `Không xoá được object ${key}: ${error?.message ?? error}`,
        ),
      );
  }

  /** null nếu object không tồn tại. */
  async size(key: string) {
    try {
      const head = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return Number(head.ContentLength ?? 0);
    } catch {
      return null;
    }
  }

  /** Stream toàn bộ object, dùng khi phải trả file qua backend thay vì presigned URL. */
  async getStream(key: string) {
    const res = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    return res.Body as Readable;
  }

  /** Đọc vài KB đầu để nhận diện loại file theo nội dung. */
  async head(key: string, bytes = 4100) {
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Range: `bytes=0-${bytes - 1}`,
      }),
    );
    return Buffer.from(await res.Body!.transformToByteArray());
  }

  async presignUpload(key: string, contentType?: string) {
    await this.ensureBucket();
    return getSignedUrl(
      this.presignClient,
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: contentType,
      }),
      { expiresIn: PRESIGN_TTL_SECONDS },
    );
  }

  presignDownload(
    key: string,
    fileName: string,
    inline = false,
    forOnlyOffice = false,
  ) {
    const disposition = `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(fileName)}`;
    return getSignedUrl(
      forOnlyOffice ? this.onlyOfficeClient : this.presignClient,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: disposition,
      }),
      { expiresIn: PRESIGN_TTL_SECONDS },
    );
  }
}
