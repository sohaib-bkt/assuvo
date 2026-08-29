import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { extname, join, resolve } from 'path';

export interface StoredFile {
  key: string;
  url: string;
}

/**
 * File storage abstraction for client documents (Sprint 3).
 *
 * Current driver: local filesystem (dev-friendly, zero external dependency).
 * The stored `url` is driver-relative (`/files/<key>`) so switching to
 * Cloudflare R2 / S3 later only requires replacing the save() implementation
 * while keeping URLs opaque.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);

  constructor(private readonly config: ConfigService) {}

  async save(buffer: Buffer, originalName: string): Promise<StoredFile> {
    const dir = this.uploadDir();
    await mkdir(dir, { recursive: true });

    const ext = extname(originalName).toLowerCase().slice(0, 16);
    const key = `${randomUUID()}${ext}`;
    await writeFile(join(dir, key), buffer);

    return { key, url: `/files/${key}` };
  }

  absolutePath(key: string): string {
    return join(this.uploadDir(), key);
  }

  /** Root directory where stored files live (for static /files serving). */
  get uploadRoot(): string {
    return this.uploadDir();
  }

  private uploadDir(): string {
    const configured = this.config.get<string>('UPLOAD_DIR');
    if (configured && configured.trim().length > 0) {
      return resolve(configured);
    }
    return join(process.cwd(), 'uploads');
  }
}
